import { test, expect } from "@playwright/test";

test.describe("Department, Branch Manager and Settings Consolidation E2E", () => {
  test.beforeEach(async ({ page }) => {
    // Authenticate as ORG_ADMIN with appropriate permissions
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
  });

  test("1. Settings gear icon is removed from upper toolbar", async ({ page }) => {
    await page.goto("/super-admin/home");
    // Verify toolbar Settings button does NOT exist
    const settingsButton = page.locator('header button[aria-label="Settings"]');
    await expect(settingsButton).toHaveCount(0);
  });

  test("2. Settings card is removed from main dashboard", async ({ page }) => {
    await page.goto("/super-admin/home");
    await page.waitForLoadState("networkidle");
    // Main dashboard cards should NOT contain Settings
    const settingsCard = page.locator(".ant-card").filter({ hasText: /^Settings$/ });
    await expect(settingsCard).toHaveCount(0);
  });

  test("3. Profile page has Organization Settings card for ORG_ADMIN and links to settings hub", async ({ page }) => {
    await page.goto("/super-admin/profile");
    await page.waitForLoadState("networkidle");

    const settingsCard = page.getByText("Organization Settings");
    await expect(settingsCard).toBeVisible();

    // Click Open Settings
    await page.getByRole("button", { name: "Open Settings" }).click();
    await expect(page).toHaveURL(/\/super-admin\/settings/);
  });

  test("4. Standard employee cannot see Organization Settings card in Profile", async ({ page }) => {
    // Override auth state with EMPLOYEE
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "persist:root",
        JSON.stringify({
          auth: JSON.stringify({
            token: "valid-e2e-employee-token",
            user: {
              id: "usr_emp_456",
              name: "Support Agent",
              role: "EMPLOYEE",
              isSystemAdmin: false,
              permissions: ["tickets:read"],
            },
          }),
          _persist: JSON.stringify({ version: -1, rehydrated: true }),
        }),
      );
    });

    await page.goto("/agent/profile");
    await page.waitForLoadState("networkidle");

    const settingsCard = page.getByText("Organization Settings");
    await expect(settingsCard).toHaveCount(0);
  });

  test("5. Department Management page displays Add Department, opens modal with manager options", async ({ page }) => {
    // Mock departments API
    await page.route("**/orgStructure/departments*", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          json: {
            success: true,
            data: {
              data: [
                {
                  id: "dept_1",
                  name: "Information Technology",
                  code: "IT",
                  email: "it@supportmi.test",
                  isActive: true,
                  _count: { users: 5, tickets: 12 },
                  manager: { id: "usr_m1", name: "Ramesh Sharma" },
                },
              ],
              meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
            },
          },
        });
      } else {
        await route.continue();
      }
    });

    // Mock agents options
    await page.route("**/agents/options*", async (route) => {
      await route.fulfill({
        json: {
          success: true,
          data: [
            { id: "usr_m1", name: "Ramesh Sharma" },
            { id: "usr_m2", name: "Kavita Rao" },
          ],
        },
      });
    });

    await page.goto("/super-admin/departments");
    await page.waitForLoadState("networkidle");

    // Add department button exists
    const addBtn = page.getByRole("button", { name: "Add department" });
    await expect(addBtn).toBeVisible();

    // Table rows exist
    await expect(page.getByText("Information Technology")).toBeVisible();
    await expect(page.getByText("Ramesh Sharma")).toBeVisible();

    // Click Add department
    await addBtn.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByLabel("Department name")).toBeVisible();
    await expect(page.getByLabel("Department manager")).toBeVisible();
  });
});
