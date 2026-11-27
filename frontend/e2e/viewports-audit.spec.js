import { test, expect } from "@playwright/test";

const viewports = [
  { name: "360px", width: 360, height: 740 },
  { name: "390px", width: 390, height: 844 },
  { name: "768px", width: 768, height: 1024 },
  { name: "1024px", width: 1024, height: 768 },
  { name: "1440px", width: 1440, height: 900 },
];

test.describe("Responsive viewport tests for Departments and Settings", () => {
  for (const vp of viewports) {
    test(`renders cleanly at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.addInitScript(() => {
        sessionStorage.setItem(
          "persist:root",
          JSON.stringify({
            auth: JSON.stringify({
              token: "valid-e2e-admin-token",
              user: {
                id: "usr_admin_123",
                name: "Super Administrator",
                role: "ORG_ADMIN",
                isSystemAdmin: true,
                permissions: [
                  "departments:read",
                  "departments:write",
                  "branches:read",
                  "branches:write",
                  "settings:read",
                  "settings:write",
                  "agents:read",
                ],
              },
            }),
            _persist: JSON.stringify({ version: -1, rehydrated: true }),
          }),
        );
      });

      await page.route("**/orgStructure/departments*", async (route) => {
        await route.fulfill({
          json: {
            success: true,
            data: {
              data: [
                {
                  id: "dept_1",
                  name: "Customer Support",
                  code: "CS",
                  email: "cs@supportmi.test",
                  isActive: true,
                  _count: { users: 3, tickets: 8 },
                  manager: { id: "usr_m1", name: "Ramesh Sharma" },
                },
              ],
              meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
            },
          },
        });
      });

      // Check profile page at viewport
      await page.goto("/super-admin/profile");
      await page.waitForLoadState("networkidle");
      await expect(page.getByText("Organization Settings")).toBeVisible();
      await page.screenshot({ path: `e2e/screenshots/profile_${vp.name}.png` });

      // Check departments page at viewport
      await page.goto("/super-admin/departments");
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { name: "Departments" })).toBeVisible();
      await page.screenshot({ path: `e2e/screenshots/departments_${vp.name}.png` });
    });
  }
});
