import { expect, test } from "@playwright/test";

async function openForm(page, role) {
  const user = { id: "user", name: "Test User", organizationId: "org", role,
    isSystemAdmin: role === "ORG_ADMIN", permissions: ["tickets:read", "tickets:create", "tickets:assign_vendor"] };
  const calls = [];
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === "POST") calls.push({ path, body: request.postDataJSON() });
    const data = path.endsWith("/auth/me") ? { user }
      : path.endsWith("/helpdesk/settings/tickets") ? { ticketRules: { customerEnabled: true }, externalVendor: { enabled: true } }
      : path.endsWith("/tickets/vendor-eligible") ? { data: [{ id: url.searchParams.get("page") === "2" ? "ticket2" : "ticket1",
        ticketNo: "TKT-001", subject: "Broken AC", description: "AC needs repair", status: "OPEN" }], meta: { totalPages: 2 } }
      : path.endsWith("/vendors") ? [{ id: "vendor1", name: "Acme Repairs", code: "V1", email: "vendor@example.test", additionalEmails: [] }]
      : path.endsWith("/assign-existing-vendor") ? { approvalRequired: false }
      : path.endsWith("/tickets") && request.method() === "POST" ? { id: "created1" }
      : path.includes("branches") ? { branches: [], canViewAll: true } : [];
    return route.fulfill({ status: 200, headers, json: { success: true, data } });
  });
  await page.addInitScript(sessionUser => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser, clockedIn: false, clockLog: null }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  await page.goto(role === "ORG_ADMIN" ? "/super-admin/tickets/new" : "/agent/tickets/new");
  return calls;
}

test("searches and pages eligible internal tickets", async ({ page }) => {
  await openForm(page, "ORG_ADMIN");
  await page.getByRole("button", { name: "Vendor Ticket" }).click();
  await page.getByText("Use existing internal ticket").click();
  await page.getByRole("combobox", { name: /Internal ticket/ }).click();
  const search = page.waitForRequest(req => req.url().includes("vendor-eligible") && req.url().includes("search=Broken"));
  await page.getByRole("combobox", { name: /Internal ticket/ }).fill("Broken");
  await search;
  const next = page.waitForRequest(req => req.url().includes("vendor-eligible") && req.url().includes("page=2"));
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await next;
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
});

for (const role of ["ORG_ADMIN", "EMPLOYEE"]) {
  test(`${role} assigns an existing internal ticket`, async ({ page }) => {
    await page.setViewportSize(role === "EMPLOYEE" ? { width: 390, height: 844 } : { width: 1440, height: 850 });
    const calls = await openForm(page, role);
    await expect(page.getByText("Internal request", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Vendor Ticket" }).click();
    await expect(page.getByText("Internal request", { exact: true })).toHaveCount(0);
    await page.getByText("Use existing internal ticket").click();
    await page.getByRole("combobox", { name: "Internal ticket" }).click();
    await page.getByText("TKT-001 — Broken AC").click();
    await expect(page.getByText("AC needs repair")).toBeVisible();
    await page.getByRole("combobox", { name: /External Vendor/ }).click();
    await page.getByText("Acme Repairs (V1)").click();
    await page.getByRole("button", { name: "Assign to Vendor" }).click();
    await expect(page).toHaveURL(/\/tickets\/ticket1$/);
    expect(calls).toEqual([{ path: expect.stringMatching(/\/tickets\/ticket1\/assign-existing-vendor$/),
      body: { vendorId: "vendor1", recipientEmails: ["vendor@example.test"] } }]);
  });

  test(`${role} creates a new vendor request after switching sources`, async ({ page }) => {
    const calls = await openForm(page, role);
    await page.getByRole("button", { name: "Vendor Ticket" }).click();
    await expect(page.getByRole("radio", { name: "Create new request" })).toBeChecked();
    await page.getByText("Use existing internal ticket").click();
    await page.getByRole("combobox", { name: /Internal ticket/ }).click();
    await page.getByText("TKT-001 — Broken AC").click();
    await page.getByText("Create new request").click();
    await expect(page.getByText("AC needs repair")).toHaveCount(0);
    await page.getByRole("combobox", { name: /External Vendor/ }).click();
    await page.getByText("Acme Repairs (V1)").click();
    await page.getByRole("textbox", { name: /Subject/ }).fill("New repair");
    await page.getByRole("textbox", { name: /Description/ }).fill("The equipment needs repair");
    await page.getByRole("button", { name: role === "ORG_ADMIN" ? "Create Ticket" : "Submit Ticket" }).click();
    await expect(page).toHaveURL(/\/tickets\/created1$/);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toMatch(/\/tickets$/);
    expect(calls[0].body).toMatchObject({ channel: "INTERNAL", subject: "New repair",
      vendorAssignment: { vendorId: "vendor1", recipientEmails: ["vendor@example.test"] } });
  });
}
