import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  isRole,
  roleHasPermission,
  taskStatusUpdateSchema,
  taskUpsertSchema,
} from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byId = z.strictObject({ id: z.string().min(1).max(64) });
const listSchema = z.strictObject({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).max(100000).default(0),
  status: z.enum(["todo", "in_progress", "done", "cancelled"]).optional(),
});
const taskInputSchema = z.union([taskStatusUpdateSchema, taskUpsertSchema]);

function canReadLeadDetails(role: unknown): boolean {
  return isRole(role) && roleHasPermission(role, "leads.read");
}

function isRestrictedRole(role: unknown): boolean {
  return role === "staff" || role === "editor";
}

function taskView(task: any, leadMap: Map<string, any>, canReadLeads: boolean) {
  return {
    ...task,
    lead: canReadLeads && task.leadId ? (leadMap.get(task.leadId) ?? { id: task.leadId }) : null,
  };
}

async function loadLeadMap(
  db: any,
  leadIds: string[],
  canReadLeads: boolean,
): Promise<Map<string, any>> {
  if (!canReadLeads || leadIds.length === 0) return new Map<string, any>();
  const rows = await db
    .select({
      id: schema.leads.id,
      name: schema.leads.name,
      email: schema.leads.email,
      phone: schema.leads.phone,
      company: schema.leads.company,
      status: schema.leads.status,
    })
    .from(schema.leads)
    .where(inArray(schema.leads.id, Array.from(new Set(leadIds))))
    .limit(100);
  return new Map(rows.map((row: any) => [row.id, row]));
}

async function assertAssigned(db: any, taskId: string, userId: string) {
  const [assignment] = await db
    .select({ taskId: schema.taskAssignees.taskId })
    .from(schema.taskAssignees)
    .where(and(eq(schema.taskAssignees.taskId, taskId), eq(schema.taskAssignees.userId, userId)))
    .limit(1);
  if (!assignment) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only access tasks assigned to you",
    });
  }
}

export const adminTasksRouter = router({
  list: permissionProcedure("tasks.own")
    .input(listSchema)
    .query(async ({ ctx, input }) => {
      const restricted = isRestrictedRole(ctx.user.role);
      let rows;
      if (restricted) {
        const assigned = await ctx.db
          .select({ taskId: schema.taskAssignees.taskId })
          .from(schema.taskAssignees)
          .where(eq(schema.taskAssignees.userId, ctx.user.id as string))
          .limit(1000);
        const ids = assigned.map((a) => a.taskId);
        if (ids.length === 0) return { items: [], assignees: [], nextOffset: null };
        const where = input.status
          ? and(inArray(schema.tasks.id, ids), eq(schema.tasks.status, input.status))
          : inArray(schema.tasks.id, ids);
        rows = await ctx.db
          .select()
          .from(schema.tasks)
          .where(where)
          .orderBy(desc(schema.tasks.updatedAt))
          .limit(input.limit + 1)
          .offset(input.offset);
      } else {
        const where = input.status ? eq(schema.tasks.status, input.status) : undefined;
        rows = await ctx.db
          .select()
          .from(schema.tasks)
          .where(where)
          .orderBy(desc(schema.tasks.updatedAt))
          .limit(input.limit + 1)
          .offset(input.offset);
      }

      const hasMore = rows.length > input.limit;
      const items = hasMore ? rows.slice(0, input.limit) : rows;
      const taskIds = items.map((t) => t.id);
      const assignees = taskIds.length
        ? await ctx.db
            .select()
            .from(schema.taskAssignees)
            .where(inArray(schema.taskAssignees.taskId, taskIds))
            .limit(2000)
        : [];
      const leadMap = await loadLeadMap(
        ctx.db,
        items.map((t) => t.leadId).filter((id): id is string => Boolean(id)),
        canReadLeadDetails(ctx.user.role),
      );
      return {
        items: items.map((t) => taskView(t, leadMap, canReadLeadDetails(ctx.user.role))),
        assignees,
        nextOffset: hasMore ? input.offset + input.limit : null,
      };
    }),

  get: permissionProcedure("tasks.own")
    .input(byId)
    .query(async ({ ctx, input }) => {
      const [task] = await ctx.db
        .select()
        .from(schema.tasks)
        .where(eq(schema.tasks.id, input.id))
        .limit(1);
      if (!task) throw new TRPCError({ code: "NOT_FOUND" });
      if (isRestrictedRole(ctx.user.role))
        await assertAssigned(ctx.db, input.id, ctx.user.id as string);
      const assignees = await ctx.db
        .select()
        .from(schema.taskAssignees)
        .where(eq(schema.taskAssignees.taskId, input.id))
        .limit(100);
      const leadMap = await loadLeadMap(
        ctx.db,
        task.leadId ? [task.leadId] : [],
        canReadLeadDetails(ctx.user.role),
      );
      return {
        task: taskView(task, leadMap, canReadLeadDetails(ctx.user.role)),
        assignees,
      };
    }),

  upsert: permissionProcedure("tasks.own")
    .input(taskInputSchema)
    .mutation(async ({ ctx, input }) => {
      const keys = Object.keys(input);
      const statusOnly = keys.length === 2 && keys.includes("id") && keys.includes("status");
      if (ctx.user.role === "staff" && !statusOnly) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Staff may only update task status",
        });
      }
      if (ctx.user.role === "staff" && !("id" in input)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Staff cannot create tasks" });
      }

      const now = new Date();
      let taskId: string;
      let finalAssigneeIds: string[] = [];
      let auditInput: Record<string, unknown>;
      let auditAction = "task.update";

      if (statusOnly) {
        const patch = input as z.infer<typeof taskStatusUpdateSchema>;
        taskId = patch.id;
        const [existing] = await ctx.db
          .select({ id: schema.tasks.id })
          .from(schema.tasks)
          .where(eq(schema.tasks.id, patch.id))
          .limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
        if (isRestrictedRole(ctx.user.role))
          await assertAssigned(ctx.db, patch.id, ctx.user.id as string);
        await ctx.db
          .update(schema.tasks)
          .set({ status: patch.status, updatedAt: now })
          .where(eq(schema.tasks.id, patch.id));
        auditInput = { status: patch.status };
      } else {
        const patch = input as z.infer<typeof taskUpsertSchema>;
        const { id, assigneeIds, ...data } = patch;
        if (data.leadId) {
          const [lead] = await ctx.db
            .select({ id: schema.leads.id })
            .from(schema.leads)
            .where(eq(schema.leads.id, data.leadId))
            .limit(1);
          if (!lead) throw new TRPCError({ code: "BAD_REQUEST", message: "leadId not found" });
        }

        const requestedAssignees = Array.from(new Set(assigneeIds));
        finalAssigneeIds =
          ctx.user.role === "editor"
            ? Array.from(new Set([ctx.user.id as string]))
            : requestedAssignees;

        if (finalAssigneeIds.length > 0) {
          const users = await ctx.db
            .select({ id: schema.user.id })
            .from(schema.user)
            .where(and(inArray(schema.user.id, finalAssigneeIds), eq(schema.user.banned, false)))
            .limit(100);
          const known = new Set(users.map((u) => u.id));
          for (const uid of finalAssigneeIds) {
            if (!known.has(uid)) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: `Unknown or disabled assignee: ${uid}`,
              });
            }
          }
        }

        const dueAt = data.dueAt ? new Date(data.dueAt * 1000) : null;
        if (id) {
          const [existing] = await ctx.db
            .select({ id: schema.tasks.id })
            .from(schema.tasks)
            .where(eq(schema.tasks.id, id))
            .limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
          if (isRestrictedRole(ctx.user.role))
            await assertAssigned(ctx.db, id, ctx.user.id as string);
          await ctx.db
            .update(schema.tasks)
            .set({ ...data, dueAt, updatedAt: now })
            .where(eq(schema.tasks.id, id));
          taskId = id;
        } else {
          taskId = newId();
          auditAction = "task.create";
          await ctx.db.insert(schema.tasks).values({
            id: taskId,
            ...data,
            dueAt,
            createdById: ctx.user.id,
            createdAt: now,
            updatedAt: now,
          });
        }

        await ctx.db.delete(schema.taskAssignees).where(eq(schema.taskAssignees.taskId, taskId));
        for (const uid of finalAssigneeIds) {
          await ctx.db
            .insert(schema.taskAssignees)
            .values({ taskId, userId: uid })
            .onConflictDoNothing();
        }
        auditInput = {
          title: data.title,
          status: data.status,
          assigneeIds: finalAssigneeIds,
          leadId: data.leadId ?? null,
        };
      }

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: auditAction,
        entity: "task",
        entityId: taskId,
        diff: auditInput,
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const, id: taskId };
    }),

  remove: permissionProcedure("tasks.own")
    .input(byId)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select({ id: schema.tasks.id, title: schema.tasks.title })
        .from(schema.tasks)
        .where(eq(schema.tasks.id, input.id))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      if (isRestrictedRole(ctx.user.role))
        await assertAssigned(ctx.db, input.id, ctx.user.id as string);
      await ctx.db.delete(schema.tasks).where(eq(schema.tasks.id, input.id));
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "task.delete",
        entity: "task",
        entityId: input.id,
        diff: { title: existing.title },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),
});

export type AdminTasksRouter = typeof adminTasksRouter;
