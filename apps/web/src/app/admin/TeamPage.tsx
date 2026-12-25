import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  inviteUserSchema,
  ROLES,
  taskUpsertSchema,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "@company/shared";
import type { Role, TaskPriority, TaskStatus } from "@company/shared";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { formatDate, toUnixSeconds } from "../utils";
import { DashboardCard, DeleteButton, SkeletonGrid, StatusBadge } from "../components/ui";

type Tab = "users" | "invites" | "tasks";
type InviteDraft = { name: string; email: string; role: Role };
type CreatedInvite = {
  id: string;
  email: string;
  role: Role;
  url: string | null;
  expiresAt: number;
};

const emptyInvite: InviteDraft = { name: "", email: "", role: "staff" };

export function TeamPage() {
  const { notify } = useFeedback();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>("users");
  const [invite, setInvite] = useState<InviteDraft>(emptyInvite);
  const [createdInvites, setCreatedInvites] = useState<CreatedInvite[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskStatus, setTaskStatus] = useState<TaskStatus>("todo");
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("medium");
  const [taskDue, setTaskDue] = useState("");
  const [taskAssignees, setTaskAssignees] = useState<string[]>([]);
  const [focused, setFocused] = useState<string | null>(null);

  const users = useQuery(trpc.admin.team.list.queryOptions());
  const tasks = useQuery(trpc.admin.tasks.list.queryOptions({ limit: 100, offset: 0 }));
  const updateRole = useMutation(trpc.admin.team.updateRole.mutationOptions({ onSuccess: () => queryClient.invalidateQueries(trpc.admin.team.pathFilter()) }));
  const setEnabled = useMutation(trpc.admin.team.setEnabled.mutationOptions({ onSuccess: () => queryClient.invalidateQueries(trpc.admin.team.pathFilter()) }));
  const revokeSessions = useMutation(trpc.admin.team.revokeSessions.mutationOptions());
  const resetTwoFactor = useMutation(trpc.admin.team.resetTwoFactor.mutationOptions());
  const deleteUser = useMutation(trpc.admin.team.remove.mutationOptions({ onSuccess: () => queryClient.invalidateQueries(trpc.admin.team.pathFilter()) }));
  const inviteUser = useMutation(trpc.admin.team.invite.mutationOptions());
  const upsertTask = useMutation(trpc.admin.tasks.upsert.mutationOptions({ onSuccess: () => queryClient.invalidateQueries(trpc.admin.tasks.pathFilter()) }));
  const removeTask = useMutation(trpc.admin.tasks.remove.mutationOptions({ onSuccess: () => queryClient.invalidateQueries(trpc.admin.tasks.pathFilter()) }));

  useEffect(() => {
    const focus = params.get("focus");
    if (focus) {
      setFocused(focus);
      setTab("users");
    }
  }, [params]);

  const members = users.data?.items ?? [];
  const assigneeNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) map.set(member.id, member.name);
    return map;
  }, [members]);

  const sendInvite = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = inviteUserSchema.safeParse(invite);
    if (!parsed.success) {
      notify({ tone: "error", title: "Validation failed", message: "Enter a name, valid email, and role." });
      return;
    }
    try {
      const result = await inviteUser.mutateAsync(parsed.data);
      setCreatedInvites((current) => [{ id: result.userId, email: invite.email, role: invite.role, url: result.inviteUrl, expiresAt: result.expiresAt }, ...current]);
      setInvite(emptyInvite);
      notify({ tone: "success", title: "Invite created", message: "The invite link is ready to share." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invite failed.";
      notify({ tone: "error", title: "Invite failed", message });
    }
  };

  const createTask = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = taskUpsertSchema.safeParse({ title: taskTitle, description: taskDescription || undefined, status: taskStatus, priority: taskPriority, dueAt: toUnixSeconds(taskDue), assigneeIds: taskAssignees });
    if (!parsed.success) {
      notify({ tone: "error", title: "Validation failed", message: "Check the task fields and try again." });
      return;
    }
    try {
      await upsertTask.mutateAsync(parsed.data);
      setTaskTitle(""); setTaskDescription(""); setTaskDue(""); setTaskAssignees([]);
      notify({ tone: "success", title: "Task created", message: "The task was added to the board." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Task create failed.";
      notify({ tone: "error", title: "Task create failed", message });
    }
  };

  if (users.isPending || tasks.isPending) return <div className="page"><SkeletonGrid /></div>;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Team</h1>
          <p className="page-subtitle">Users, roles, invitations, and the shared task board.</p>
        </div>
      </div>
      <div className="tabs">
        <button type="button" className={tab === "users" ? "tab active" : "tab"} onClick={() => setTab("users")}>Users & Roles</button>
        <button type="button" className={tab === "invites" ? "tab active" : "tab"} onClick={() => setTab("invites")}>Invites</button>
        <button type="button" className={tab === "tasks" ? "tab active" : "tab"} onClick={() => setTab("tasks")}>Tasks</button>
      </div>

      {tab === "users" ? (
        <div className="grid three">
          {members.map((member) => {
            const isSelf = user?.id === member.id;
            return (
              <DashboardCard key={member.id} title={member.name} subtitle={member.email}>
                <div className="stack" style={{ gap: 12 }}>
                  <div className="row row-center" style={{ gap: 6, alignItems: "center" }}>
                    <StatusBadge value={member.banned ? "banned" : "active"} />
                    <span className={member.twoFactorEnabled ? "badge badge-green" : "badge badge-orange"}>2FA {member.twoFactorEnabled ? "on" : "off"}</span>
                    {isSelf ? <span className="badge badge-blue">you</span> : null}
                    {focused === member.id ? <span className="badge badge-blue">selected</span> : null}
                  </div>
                  <label className="field">
                    <span className="field-label">Role</span>
                    <select className="select" value={member.role} onChange={(event) => void updateRole.mutateAsync({ userId: member.id, role: event.target.value as Role }).catch((error) => notify({ tone: "error", title: "Role update failed", message: error instanceof Error ? error.message : "Update failed." }))}>
                      {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                    </select>
                  </label>
                  <div className="stack" style={{ gap: 8 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <button type="button" className="btn btn-small" style={{ width: "100%" }} disabled={setEnabled.isPending || isSelf} onClick={() => void setEnabled.mutateAsync({ userId: member.id, enabled: member.banned }).catch((error) => notify({ tone: "error", title: member.banned ? "Enable failed" : "Disable failed", message: error instanceof Error ? error.message : "Action failed." }))}>
                        {member.banned ? "Enable" : "Disable"}
                      </button>
                      <button type="button" className="btn btn-small" style={{ width: "100%" }} onClick={() => void revokeSessions.mutateAsync({ userId: member.id }).then(() => notify({ tone: "success", title: "Sessions revoked", message: `${member.name} was signed out.` })).catch((error) => notify({ tone: "error", title: "Revoke failed", message: error instanceof Error ? error.message : "Action failed." }))}>Revoke sessions</button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <DeleteButton style={{ width: "100%" }} itemType="2FA enrollment" itemLabel={member.name} impactNote="TOTP enrollment is removed and all sessions are revoked." label="Reset 2FA" onDelete={async () => { try { await resetTwoFactor.mutateAsync({ userId: member.id }); } catch (error) { notify({ tone: "error", title: "2FA reset failed", message: error instanceof Error ? error.message : "Reset failed." }); } }} />
                      <DeleteButton style={{ width: "100%" }} itemType="user" itemLabel={member.name} impactNote="Permanently deletes this user, revokes sessions, and removes 2FA/auth credentials. This cannot be undone." label="Delete" disabled={isSelf || deleteUser.isPending} onDelete={async () => { try { await deleteUser.mutateAsync({ userId: member.id }); notify({ tone: "success", title: "User deleted", message: `${member.name} was permanently removed.` }); } catch (error) { notify({ tone: "error", title: "Delete failed", message: error instanceof Error ? error.message : "Delete failed." }); } }} />
                    </div>
                  </div>
                  <div className="small muted">Joined {formatDate(member.createdAt)}</div>
                </div>
              </DashboardCard>
            );
          })}
        </div>
      ) : null}

      {tab === "invites" ? (
        <div className="grid two">
          <DashboardCard title="Create invite" subtitle="One-time token valid for 24 hours.">
            <form onSubmit={sendInvite}>
              <label className="field"><span className="field-label">Name</span><input className="input" required value={invite.name} onChange={(event) => setInvite({ ...invite, name: event.target.value })} /></label>
              <label className="field"><span className="field-label">Email</span><input className="input" type="email" required value={invite.email} onChange={(event) => setInvite({ ...invite, email: event.target.value })} /></label>
              <label className="field"><span className="field-label">Role</span><select className="select" value={invite.role} onChange={(event) => setInvite({ ...invite, role: event.target.value as Role })}>{ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></label>
              <button type="submit" className="btn btn-primary" disabled={inviteUser.isPending}>{inviteUser.isPending ? "Creating..." : "Create invite"}</button>
            </form>
          </DashboardCard>
          <div className="stack">
            {createdInvites.map((created) => (
              <DashboardCard key={created.id} title={created.email} subtitle={`${created.role} · expires ${formatDate(new Date(created.expiresAt * 1000))}`}>
                <p className="mono small" style={{ wordBreak: "break-all" }}>{created.url ?? "Invite link available on non-production environments only."}</p>
                <div className="row">
                  <button type="button" className="btn btn-small" onClick={() => void navigator.clipboard.writeText(created.url ?? "").then(() => notify({ tone: "success", title: "Invite copied", message: "Share the link with the invitee." }))}>Copy link</button>
                  <button type="button" className="btn btn-small" onClick={() => notify({ tone: "info", title: "Resend unavailable", message: "Invite resending is not available in this API version." })}>Resend</button>
                </div>
              </DashboardCard>
            ))}
            {createdInvites.length === 0 ? <DashboardCard title="No new invites" subtitle="Invites created in this session appear here."><p className="muted">Create an invite to generate a link.</p></DashboardCard> : null}
          </div>
        </div>
      ) : null}

      {tab === "tasks" ? (
        <div className="stack">
          <DashboardCard title="Create task" subtitle="Assign team members and track delivery.">
            <form onSubmit={createTask}>
              <div className="row">
                <label className="field"><span className="field-label">Title</span><input className="input" required value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} /></label>
                <label className="field"><span className="field-label">Due date</span><input className="input" type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} /></label>
              </div>
              <label className="field"><span className="field-label">Description</span><textarea className="textarea" value={taskDescription} onChange={(event) => setTaskDescription(event.target.value)} /></label>
              <div className="row">
                <label className="field"><span className="field-label">Status</span><select className="select" value={taskStatus} onChange={(event) => setTaskStatus(event.target.value as TaskStatus)}>{TASK_STATUSES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                <label className="field"><span className="field-label">Priority</span><select className="select" value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as TaskPriority)}>{TASK_PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                <label className="field"><span className="field-label">Assignees</span><select className="select" multiple value={taskAssignees} onChange={(event) => setTaskAssignees(Array.from(event.target.selectedOptions).map((option) => option.value))}>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
              </div>
              <button type="submit" className="btn btn-primary" disabled={upsertTask.isPending}>{upsertTask.isPending ? "Creating..." : "Create task"}</button>
            </form>
          </DashboardCard>
          <div className="kanban">
            {TASK_STATUSES.map((status) => (
              <div className="kanban-col" key={status}>
                <h3 className="kanban-title">{status.replaceAll("_", " ")}</h3>
                {(tasks.data?.items ?? []).filter((task) => task.status === status).map((task) => (
                  <DashboardCard key={task.id} title={task.title} subtitle={task.description ?? "No description"} deleteLabel={task.title} impactNote="The task is permanently removed." deleteDisabled={removeTask.isPending} onDelete={async () => { try { await removeTask.mutateAsync({ id: task.id }); } catch (error) { const message = error instanceof Error ? error.message : "Delete failed."; notify({ tone: "error", title: "Task delete failed", message }); } }}>
                    <div className="stack">
                      <div className="row"><StatusBadge value={task.priority} /><span className="small muted">{formatDate(task.dueAt)}</span></div>
                      <select className="select" value={task.status} onChange={(event) => void upsertTask.mutateAsync({ id: task.id, status: event.target.value as TaskStatus }).catch(() => undefined)}>{TASK_STATUSES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
                      <div className="small muted">{(tasks.data?.assignees ?? []).filter((assignment) => assignment.taskId === task.id).map((assignment) => assigneeNames.get(assignment.userId) ?? assignment.userId).join(", ") || "Unassigned"}</div>
                    </div>
                  </DashboardCard>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
