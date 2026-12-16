import { expect, test } from "@playwright/test";

async function openTicketForm(page, role) {
  const user = {
    id: "test-user", name: "Test User", organizationId: "test-org", role,
    isSystemAdmin: role === "ORG_ADMIN", permissions: ["tickets:create", "tickets:assign_vendor"],
  };
  await page.route("**/api/v1/**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("/auth/me") ? { user }
      : path.endsWith("/helpdesk/settings/tickets") ? { ticketRules: { customerEnabled: true }, externalVendor: { enabled: true } }
      : path.includes("branches") ? { branches: [], canViewAll: true } : [];
    return route.fulfill({ status: 200, headers, json: { data } });
  });
  await page.addInitScript((sessionUser) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser, clockedIn: false, clockLog: null }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  await page.goto(role === "ORG_ADMIN" ? "/super-admin/tickets/new" : "/agent/tickets/new");
}

for (const role of ["ORG_ADMIN", "EMPLOYEE"]) {
  test(`${role} keeps ticket navigation in place while the form scrolls`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 850 });
    await openTicketForm(page, role);
    const nav = page.getByRole("navigation", { name: "Ticket types" });
    await expect(nav.getByRole("button")).toHaveText(["Internal Ticket", "Vendor Ticket", "Customer Ticket"]);
    await expect(nav.getByRole("button", { name: "Internal Ticket" })).toHaveAttribute("aria-current", "true");
    const content = page.locator(".ticket-create-content");
    const before = await nav.boundingBox();
    await content.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await nav.boundingBox()).toEqual(before);
    await nav.getByRole("button", { name: "Vendor Ticket" }).click();
    await expect(nav.getByRole("button", { name: "Vendor Ticket" })).toHaveAttribute("aria-current", "true");
    await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBe(0);
    await nav.getByRole("button", { name: "Customer Ticket" }).click();
    await expect(nav.getByRole("button", { name: "Customer Ticket" })).toHaveAttribute("aria-current", "true");
  });
}

test("mobile stacks navigation above the scrollable form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTicketForm(page, "ORG_ADMIN");
  const nav = page.getByRole("navigation", { name: "Ticket types" });
  await expect(nav.getByRole("button", { name: "Vendor Ticket" })).toBeVisible();
  const navBox = await nav.boundingBox();
  const contentBox = await page.locator(".ticket-create-content").boundingBox();
  expect(contentBox.y).toBeGreaterThanOrEqual(navBox.y + navBox.height);
  await nav.getByRole("button", { name: "Customer Ticket" }).click();
  await expect(nav.getByRole("button", { name: "Customer Ticket" })).toHaveAttribute("aria-current", "true");
});
