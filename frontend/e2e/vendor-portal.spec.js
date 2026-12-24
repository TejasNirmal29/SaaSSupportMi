import { expect, test } from "@playwright/test";

const ticket = {
  ticketNo: "TKT-PORTAL-QA-001",
  subject: "QA vendor portal ticket",
  description: "Check the vendor portal workflow.",
  priority: "HIGH",
  status: "IN_PROGRESS",
  vendorWorkStatus: "IN_PROGRESS",
  organizationName: "SupportMi QA",
  vendorName: "QA Vendor",
  branchName: "Head Office",
  branchCode: "HQ",
  branchAddress: "Pune",
  accessExpiresAt: "2027-01-01T00:00:00.000Z",
  pendingClosureValidation: false,
  attachments: [],
  comments: [],
  history: [],
};

test("vendor secure link verifies email and opens the assigned ticket", async ({ page }) => {
  const calls = [];
  await page.route("**/api/v1/external-tickets/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST") {
      calls.push({ path, body: request.postDataJSON() });
      if (path.endsWith("/access")) {
        return route.fulfill({ json: { success: true, data: {
          state: "OTP_REQUIRED", maskedEmail: "v***@example.test", ticketNo: ticket.ticketNo,
        } } });
      }
      if (path.endsWith("/request-otp")) return route.fulfill({ json: { success: true, data: { sent: true } } });
      if (path.endsWith("/verify-otp")) return route.fulfill({ json: { success: true, data: { verified: true } } });
      if (path.endsWith("/ticket/status") || path.endsWith("/ticket/comments")) {
        return route.fulfill({ json: { success: true, data: {} } });
      }
    }
    if (request.method() === "GET" && path.endsWith("/ticket")) {
      return route.fulfill({ json: { success: true, data: ticket } });
    }
    return route.fulfill({ json: { success: true, data: {} } });
  });

  await page.goto("/external-ticket/access#token=qa-single-use-link");
  await expect(page.getByText("Verify Your Email")).toBeVisible();
  await expect(page.getByText(ticket.ticketNo)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Send Verification OTP" }).click();
  await page.getByPlaceholder("Enter 6-digit OTP").fill("123456");
  await page.getByRole("button", { name: "Verify & Open Ticket" }).click();

  await expect(page.getByText(ticket.subject, { exact: true })).toBeVisible();
  await expect(page.getByText(ticket.description, { exact: true })).toBeVisible();
  await expect(page.getByText("Update Work Status")).toBeVisible();
  expect(calls.map(({ path }) => path)).toEqual([
    "/api/v1/external-tickets/access",
    "/api/v1/external-tickets/request-otp",
    "/api/v1/external-tickets/verify-otp",
  ]);
});

test("vendor portal lists assigned work and signs out", async ({ page }) => {
  const calls = [];
  await page.route("**/api/v1/external-tickets/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET" && path.endsWith("/portal/tickets")) {
      return route.fulfill({ json: { success: true, data: {
        email: "v***@example.test", vendorName: "QA Vendor", total: 1,
        tickets: [{ id: "ticket-qa-1", ...ticket, workStatus: "IN_PROGRESS" }],
      } } });
    }
    if (request.method() === "POST") calls.push(path);
    if (path.endsWith("/portal/open") || path.endsWith("/portal/logout")) {
      return route.fulfill({ json: { success: true, data: { opened: true, loggedOut: true } } });
    }
    if (request.method() === "GET" && path.endsWith("/ticket")) {
      return route.fulfill({ json: { success: true, data: ticket } });
    }
    return route.fulfill({ json: { success: true, data: {} } });
  });

  await page.goto("/vendor/portal");
  await expect(page.getByRole("heading", { name: "QA Vendor Portal", exact: true })).toBeVisible();
  await expect(page.getByText(ticket.subject, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open ticket" }).click();
  await expect(page).toHaveURL(/\/external-ticket\/access$/);
  await expect(page.getByText(ticket.subject, { exact: true })).toBeVisible();

  await page.goto("/vendor/portal");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Vendor portal sign-in required")).toBeVisible();
  expect(calls).toContain("/api/v1/external-tickets/portal/open");
  expect(calls).toContain("/api/v1/external-tickets/portal/logout");
});
