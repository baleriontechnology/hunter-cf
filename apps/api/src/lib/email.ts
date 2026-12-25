import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@company/db";
import type { Env } from "../env";
import { isProduction } from "../env";
import type { Db } from "./audit";

export const ADMIN_EMAILS_SETTING_KEY = "admin_emails";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(input: SendEmailInput): Promise<{ id: string }>;
}

const emailSchema = z.email().max(254);

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function assertSafeHeaderValue(value: string, field: string): void {
  if (/[\r\n]/.test(value)) {
    throw new Error(`Unsafe newline in email ${field}`);
  }
}

function validateSendEmailInput(input: SendEmailInput): void {
  if (!emailSchema.safeParse(input.to).success) {
    throw new Error("Invalid email recipient");
  }
  if (input.replyTo && !emailSchema.safeParse(input.replyTo).success) {
    throw new Error("Invalid reply-to address");
  }
  if (!input.subject || input.subject.length > 200) {
    throw new Error("Invalid email subject");
  }
  assertSafeHeaderValue(input.to, "recipient");
  assertSafeHeaderValue(input.subject, "subject");
  if (input.replyTo) assertSafeHeaderValue(input.replyTo, "reply-to");
}

export function createConsoleEmailProvider(
  log: (line: string) => void = console.info,
): EmailProvider {
  return {
    name: "console",
    async send(input) {
      validateSendEmailInput(input);
      // Do not log email bodies or recipient details; dev-only metadata is enough.
      log(
        JSON.stringify({
          type: "email",
          provider: "console",
          subjectLength: input.subject.length,
          hasHtml: Boolean(input.html),
        }),
      );
      return { id: `console-${crypto.randomUUID()}` };
    },
  };
}

function createBrevoEmailProvider(apiKey: string, from: string): EmailProvider {
  return {
    name: "brevo",
    async send(input) {
      validateSendEmailInput(input);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": apiKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            sender: { email: from },
            to: [{ email: input.to }],
            subject: input.subject,
            textContent: input.text,
            htmlContent: input.html,
            replyTo: input.replyTo ? { email: input.replyTo } : undefined,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Email provider error: ${res.status}`);
        }
        const data = (await res.json()) as { messageId?: string };
        return { id: data.messageId ?? "unknown" };
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

function createUnconfiguredEmailProvider(): EmailProvider {
  return {
    name: "unconfigured",
    async send() {
      throw new Error(
        "Email is not configured. Set EMAIL_API_KEY and EMAIL_FROM, or use a development environment for the console driver.",
      );
    },
  };
}

export function createEmailProvider(env: Env): EmailProvider {
  const apiKey = env.EMAIL_API_KEY;
  const from = env.EMAIL_FROM;
  if (apiKey && from) return createBrevoEmailProvider(apiKey, from);
  // Console driver is for local/staging only. Production must never log email bodies.
  if (!isProduction(env)) return createConsoleEmailProvider();
  return createUnconfiguredEmailProvider();
}

export function parseAdminEmails(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const raw: unknown = JSON.parse(value);
    if (!Array.isArray(raw)) return [];
    const emails = raw
      .filter((item): item is string => typeof item === "string")
      .map((item) => emailSchema.safeParse(item))
      .filter((result) => result.success)
      .map((result) => result.data)
      .slice(0, 20);
    return [...new Set(emails)];
  } catch {
    return [];
  }
}

export async function getAdminEmails(db: Db): Promise<string[]> {
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, ADMIN_EMAILS_SETTING_KEY))
    .limit(1);
  return parseAdminEmails(row?.value);
}

export interface NewLeadNotification {
  name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  service?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  message: string;
}

export function buildNewLeadNotification(lead: NewLeadNotification): SendEmailInput {
  const subject = `New website lead: ${lead.name.replace(/[\r\n]+/g, " ").trim()}`;
  const text = [
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone ?? "-"}`,
    `Company: ${lead.company ?? "-"}`,
    `Service: ${lead.service ?? "-"}`,
    `Budget: ${lead.budgetMin ?? "-"} - ${lead.budgetMax ?? "-"}`,
    "",
    lead.message,
  ].join("\n");
  const html = [
    "<h2>New website lead</h2>",
    `<p><strong>Name:</strong> ${escapeHtml(lead.name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(lead.email)}</p>`,
    `<p><strong>Phone:</strong> ${escapeHtml(lead.phone ?? "-")}</p>`,
    `<p><strong>Company:</strong> ${escapeHtml(lead.company ?? "-")}</p>`,
    `<p><strong>Service:</strong> ${escapeHtml(lead.service ?? "-")}</p>`,
    `<p><strong>Budget:</strong> ${escapeHtml(String(lead.budgetMin ?? "-"))} - ${escapeHtml(String(lead.budgetMax ?? "-"))}</p>`,
    `<p>${escapeHtml(lead.message).replace(/\n/g, "<br>")}</p>`,
  ].join("");
  return { to: "", subject, text, html };
}

export async function notifyAdminsOfLead(
  db: Db,
  email: EmailProvider,
  lead: NewLeadNotification,
): Promise<void> {
  const admins = await getAdminEmails(db);
  if (admins.length === 0) return;
  const message = buildNewLeadNotification(lead);
  await Promise.all(
    admins.map(async (to) => {
      try {
        await email.send({ ...message, to });
      } catch {
        console.error("Admin lead notification failed");
      }
    }),
  );
}

export interface LeadReplyEmailInput {
  leadName: string;
  leadEmail: string;
  subject: string;
  body: string;
  replyTo?: string;
}

export function buildLeadReplyEmail(input: LeadReplyEmailInput): SendEmailInput {
  const subject = input.subject.trim();
  assertSafeHeaderValue(subject, "subject");
  const text = `Hello ${input.leadName},\n\n${input.body}\n\n--\nBalerion Technology`;
  const html = [
    `<p>Hello ${escapeHtml(input.leadName)},</p>`,
    `<p>${escapeHtml(input.body).replace(/\n/g, "<br>")}</p>`,
    "<p>--<br>Balerion Technology</p>",
  ].join("");
  return {
    to: input.leadEmail,
    subject,
    text,
    html,
    replyTo: input.replyTo,
  };
}
