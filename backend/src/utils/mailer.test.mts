import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn().mockResolvedValue({ messageId: "test-message" }));
const createTransport = vi.hoisted(() => vi.fn(() => ({ sendMail })));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

const originalEnv = {
  APP_PUBLIC_URL: process.env.APP_PUBLIC_URL,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_SECURE: process.env.SMTP_SECURE,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
};
process.env.APP_PUBLIC_URL = "https://supportmi.test";
process.env.SMTP_HOST = "smtp.test";
process.env.SMTP_PORT = "587";
process.env.SMTP_SECURE = "false";
process.env.SMTP_USER = "notifications@supportmi.test";
process.env.SMTP_PASS = "test-only-password";

const { default: MailService } = await import("./mailer.mts");

afterAll(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("branded email delivery", () => {
  beforeEach(() => sendMail.mockClear());

  it("uses valid SMTP settings and the configured sender identity", async () => {
    await MailService.sendUserInvitation(
      "member@example.test",
      "Taylor Member",
      "https://supportmi.test/reset-password?flow=invite&token=test-token",
    );

    expect(createTransport).toHaveBeenCalledWith({
      host: "smtp.test",
      port: 587,
      secure: false,
      auth: { user: "notifications@supportmi.test", pass: "test-only-password" },
      pool: true,
      maxConnections: 2,
      maxMessages: 100,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0][0];
    expect(message.from).toContain("notifications@supportmi.test");
    expect(message.to).toBe("member@example.test");
    expect(message.html).toContain("https://supportmi.test/logo.png");
    expect(message.html).not.toContain("wixstatic");
    expect(message.html).toContain("#701a40");
    expect(message.html).toContain("#f5b041");
    expect(message.text).toContain("Support MI");
    expect(message.text).toContain("https://supportmi.test/reset-password");
  });

  it("renders the password reset email with escaped content and both formats", async () => {
    await MailService.sendPasswordReset(
      "member@example.test",
      "Taylor <Member>",
      "https://supportmi.test/reset-password?token=abc123",
      "15 minutes",
    );

    const message = sendMail.mock.calls[0][0];
    expect(message.subject).toContain("Support MI");
    expect(message.html).toContain("Taylor &lt;Member&gt;");
    expect(message.html).toContain("Reset your password");
    expect(message.text).toContain("Taylor <Member>");
    expect(message.text).toContain("15 minutes");
    expect(message.text).toContain("https://supportmi.test/reset-password?token=abc123");
  });

  it.each([
    ["ticket created", () => MailService.sendTicketCreated(["customer@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", priority: "MEDIUM", createdBy: "Taylor",
      pocName: "Taylor", pocEmail: "customer@example.test", pocPhone: "1234567890", orgSlug: "acme",
    })],
    ["assignee notification", () => MailService.sendUserAssigned(["member@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", technicianName: "Taylor", orgSlug: "acme",
    })],
    ["ticket resolution", () => MailService.sendTicketClosed(["customer@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", closedBy: "Taylor", orgSlug: "acme",
    })],
    ["ticket reply", () => MailService.sendTicketComment(["customer@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", comment: "We are checking this.",
      authorName: "Taylor", organizationSlug: "acme",
    })],
    ["escalation", () => MailService.sendEscalation(["admin@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", priority: "HIGH", hoursElapsed: 24, level: "LEVEL_1",
    })],
    ["ticket reminder", () => MailService.sendUserReminder(["member@example.test"], {
      ticketNo: "TKT-100", subject: "Wi-Fi help", technicianName: "Taylor", hoursElapsed: 24,
    })],
    ["subscription notice", () => MailService.sendSubscriptionNotification(
      ["admin@example.test"], "Payment received", "Subscription renewed", "Your plan renewed.",
    )],
  ])("adds the shared brand and text fallback to %s emails", async (_name, send) => {
    await send();
    const message = sendMail.mock.calls[0][0];
    expect(message.html).toContain("https://supportmi.test/logo.png");
    expect(message.html).toContain("#701a40");
    expect(message.text).toBeTruthy();
    expect(message.text).toContain("Support MI");
  });
});
