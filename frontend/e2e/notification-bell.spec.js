import { expect, test } from "@playwright/test";

test("notification bell stays white in the header", async ({ page }) => {
  const user = { id: "test-user", name: "Test User", organizationId: "test-org",
    role: "ORG_ADMIN", isSystemAdmin: true, permissions: [] };
  await page.route("**/api/v1/**", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("/auth/me") ? { user }
      : path.endsWith("/notifications/unread-count") ? { count: 33 } : [];
    return route.fulfill({ status: 200, headers, json: { data } });
  });
  await page.addInitScript(sessionUser => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser, clockedIn: false, clockLog: null }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  await page.goto("/super-admin/home");
  const bell = page.getByRole("button", { name: "Notifications, 33 unread" });
  await expect(bell).toBeVisible();
  await expect(bell.locator("svg path")).toHaveCSS("fill", "rgb(255, 255, 255)");
  await bell.hover();
  await expect(bell.locator("svg path")).toHaveCSS("fill", "rgb(255, 255, 255)");
});
