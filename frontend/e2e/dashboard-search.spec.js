import { expect, test } from "@playwright/test";

async function openDashboard(page, user) {
  await page.addInitScript(u => sessionStorage.setItem("persist:root", JSON.stringify({
    auth: JSON.stringify({ token: "test-token", user: u }),
    _persist: JSON.stringify({ version: -1, rehydrated: true }),
  })), user);
  await page.route("**/api/v1/**", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("/auth/me") ? { user } : path.endsWith("/public/plans") ? [] : path.endsWith("/branches") ? { branches: [] } : { data: [], meta: {} };
    return route.fulfill({ headers, json: { success: true, data } });
  });
  await page.goto(user.role === "EMPLOYEE" ? "/agent/home" : user.role === "PLATFORM_SUPER_ADMIN" ? "/platform/home" : "/super-admin/home");
}

test("search opens the matching customer import dialog with keyboard navigation", async ({ page }) => {
  await openDashboard(page, { id: "admin", name: "Admin", role: "ORG_ADMIN", organizationId: "org",
    permissions: ["dashboard:read", "contacts:read", "contacts:write"] });
  const search = page.getByRole("combobox", { name: "Search dashboard and actions" });
  await search.fill("import customer");
  await expect(page.getByRole("option", { name: /Import customers/ })).toBeVisible();
  await search.press("Enter");
  await expect(page.getByRole("dialog", { name: "Import Customers" })).toBeVisible();
  await expect(page).toHaveURL(/\/super-admin\/customers$/);
});

test("restricted roles cannot discover actions they cannot use", async ({ page }) => {
  await openDashboard(page, { id: "employee", name: "Employee", role: "EMPLOYEE", organizationId: "org",
    permissions: ["dashboard:read", "tickets:read"] });
  const search = page.getByRole("combobox", { name: "Search dashboard and actions" });
  await search.fill("import customer");
  await expect(page.getByRole("status")).toContainText("No matching");
  await search.fill("my queue");
  await expect(page.getByRole("option", { name: /My Queue/ })).toBeVisible();
  await search.press("Escape");
  await expect(page.getByRole("listbox", { name: "Quick navigation suggestions" })).toHaveCount(0);
});

test("module suggestions open on a mobile dashboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDashboard(page, { id: "employee", role: "EMPLOYEE", permissions: ["dashboard:read", "tickets:read"] });
  const search = page.getByRole("combobox", { name: "Search dashboard and actions" });
  await search.fill("my queue");
  await page.getByRole("option", { name: /My Queue/ }).click();
  await expect(page).toHaveURL(/\/agent\/tickets$/);
});

test("platform search stays in the platform portal", async ({ page }) => {
  await openDashboard(page, { id: "platform", role: "PLATFORM_SUPER_ADMIN", permissions: [] });
  const search = page.getByRole("combobox", { name: "Search dashboard and actions" });
  await search.fill("create company");
  await expect(page.getByRole("option", { name: /Create company/ })).toBeVisible();
  await search.press("Enter");
  await expect(page).toHaveURL(/\/platform\/companies\/new$/);
});
