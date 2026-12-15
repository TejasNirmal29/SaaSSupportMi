import { describe, expect, it } from "vitest";
import { buildVendorAssignmentEmail, buildVendorLifecycleEmail, buildVendorOtpEmail } from "./vendorMailer.mts";

const assignmentEmail = buildVendorAssignmentEmail({
  organizationName: "Example Organization",
  ticketNo: "TKT-100",
  subject: "Repair request",
  description: "Inspect the equipment",
  branchName: "Main",
  vendorName: "Example Vendor",
  priority: "MEDIUM",
  assignedAt: new Date("2026-12-11T00:00:00Z"),
  accessUrl: "https://supportmi.test/external-ticket/access#token=test-token",
  validityDays: 7,
});

describe("vendor email branding", () => {
  it("places the logo on an explicit white backing in the colored header", () => {
    expect(assignmentEmail.html).toContain('bgcolor="#ffffff" style="background:#ffffff;');
    expect(assignmentEmail.html).toContain('src="http://localhost:5173/logo.png"');
    expect(assignmentEmail.html).toContain("#701a40");
  });

  it("keeps verification email branding and the OTP content", () => {
    const otpEmail = buildVendorOtpEmail("TKT-100", "123456");
    expect(otpEmail.html).toContain('bgcolor="#ffffff"');
    expect(otpEmail.html).toContain("123456");
  });

  it("escapes vendor controlled lifecycle text instead of rendering raw HTML", () => {
    const email = buildVendorLifecycleEmail({
      subject: "Ticket update",
      title: "Ticket update",
      message: 'Vendor <img src=x onerror="alert(1)">\n\nResolution: <script>bad()</script>',
    });
    expect(email.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(email.html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).not.toContain("<script>bad()");
  });

  it("removes line breaks from generated mail subjects", () => {
    const email = buildVendorLifecycleEmail({
      subject: "Update\r\nBcc: attacker@example.test",
      title: "Update",
      message: "Safe body",
    });
    expect(email.subject).toBe("Update Bcc: attacker@example.test");
    expect(email.subject).not.toMatch(/[\r\n]/);
  });
});
