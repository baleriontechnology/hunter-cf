import { describe, expect, test } from "bun:test";
import { schema } from "@company/db";
import {
  ADMIN_EMAILS_SETTING_KEY,
  buildLeadReplyEmail,
  buildNewLeadNotification,
  createConsoleEmailProvider,
  createEmailProvider,
  escapeHtml,
  getAdminEmails,
  notifyAdminsOfLead,
  parseAdminEmails,
} from "../src/lib/email";
import { makeTestDb } from "./helpers";

const lead = {
  name: "Ada <Lovelace>",
  email: "ada@example.com",
  phone: null,
  company: "Analytical Engines",
  service: "Web app",
  budgetMin: 1000,
  budgetMax: 5000,
  message: "Hello\n<script>alert(1)</script>",
};

describe("email adapter", () => {
  test("console driver emits redacted metadata and checks header fields", async () => {
    const lines: string[] = [];
    const provider = createConsoleEmailProvider((line) => lines.push(line));
    expect(provider.name).toBe("console");
    const result = await provider.send({
      to: "admin@example.com",
      subject: "Hello",
      text: "Body",
      html: "<p>Body</p>",
    });
    expect(result.id).toMatch(/^console-/);
    const logged = JSON.parse(lines[0]!);
    expect(logged).toMatchObject({
      type: "email",
      provider: "console",
      subjectLength: 5,
      hasHtml: true,
    });
    expect(lines[0]).not.toContain("admin@example.com");
    expect(lines[0]).not.toContain("Body");
    await expect(
      provider.send({
        to: "admin@example.com",
        subject: "Bad\r\nBcc: evil@example.com",
        text: "Body",
      }),
    ).rejects.toThrow("Unsafe newline");
  });

  test("uses console locally/staging and leaves production unconfigured", async () => {
    expect(createEmailProvider({ ENVIRONMENT: "staging" } as never).name).toBe("console");
    expect(createEmailProvider({ ENVIRONMENT: "development" } as never).name).toBe("console");
    const prod = createEmailProvider({ ENVIRONMENT: "production" } as never);
    expect(prod.name).toBe("unconfigured");
    await expect(prod.send({ to: "a@example.com", subject: "s", text: "t" })).rejects.toThrow(
      "Email is not configured",
    );
  });

  test("escapes HTML and rejects header injection in subject", () => {
    expect(escapeHtml(`<a href="x">'&</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;",
    );
    expect(() =>
      buildLeadReplyEmail({
        leadName: lead.name,
        leadEmail: lead.email,
        subject: "Hi\r\nBcc: evil@example.com",
        body: "<b>Thanks</b>",
      }),
    ).toThrow("Unsafe newline");
    const reply = buildLeadReplyEmail({
      leadName: lead.name,
      leadEmail: lead.email,
      subject: "Hello there",
      body: "<b>Thanks</b>",
    });
    expect(reply.subject).toBe("Hello there");
    expect(reply.html).toContain("Ada &lt;Lovelace&gt;");
    expect(reply.html).toContain("&lt;b&gt;Thanks&lt;/b&gt;");
    expect(buildNewLeadNotification(lead).html).toContain(
      "Hello<br>&lt;script&gt;alert(1)&lt;/script&gt;",
    );
  });

  test("reads admin emails from settings and notifies each once", async () => {
    const { db } = makeTestDb();
    await db.insert(schema.settings).values({
      key: ADMIN_EMAILS_SETTING_KEY,
      value: JSON.stringify(["one@example.com", "two@example.com"]),
    });
    expect(await getAdminEmails(db as never)).toEqual(["one@example.com", "two@example.com"]);
    expect(parseAdminEmails('["bad","ok@example.com"]')).toEqual(["ok@example.com"]);
    expect(parseAdminEmails("not json")).toEqual([]);

    const sent: string[] = [];
    await notifyAdminsOfLead(
      db as never,
      {
        name: "test",
        async send(input) {
          sent.push(input.to);
          return { id: "sent" };
        },
      },
      lead,
    );
    expect(sent).toEqual(["one@example.com", "two@example.com"]);
  });
});
