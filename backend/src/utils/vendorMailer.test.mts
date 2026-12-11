import { describe, expect, it } from "vitest";
import { buildVendorAssignmentEmail, buildVendorOtpEmail } from "./vendorMailer.mts";

const assignmentEmail = buildVendorAssignmentEmail({
  organizationName: "Example Organization",
  ticketNo: "TKT-100",
  subject: "Repair request",
  description: "Inspect the equipment",
  branchName: "Main",
  vendorName: "Example Vendor",
  priority: "MEDIUM",
  assignedAt: new Date("2026-12-11T00:00:00Z"),
  accessUrl: "https://supportmi.test/external-ticket/access?token=test-token",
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
});
