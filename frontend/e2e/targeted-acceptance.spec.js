import { test, expect } from "@playwright/test";

const apiBase = process.env.PLAYWRIGHT_API_URL || process.env.VITE_BASE_URL ||
  (!process.env.CI ? "http://127.0.0.1:5000/api/v1" : null);

test.describe("Targeted Acceptance Verification: Department, Branch & Settings", () => {
  test("1. Full browser lifecycle: create dept, assign manager, edit, change manager, clear manager, delete", async ({ page }) => {
    let deptList = [];
    const mockUsers = [
      { id: "usr_m1", name: "Ananya Sharma" },
      { id: "usr_m2", name: "Vikram Malhotra" },
    ];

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

    await page.route("**/agents/options*", async (route) => {
      await route.fulfill({ json: { success: true, data: mockUsers } });
    });

    await page.route("**/orgStructure/departments**", async (route) => {
      const method = route.request().method();
      const url = new URL(route.request().url());

      if (method === "GET") {
        await route.fulfill({
          json: {
            success: true,
            data: {
              data: [...deptList],
              meta: { total: deptList.length, page: 1, limit: 10, totalPages: 1 },
            },
          },
        });
      } else if (method === "POST") {
        const body = route.request().postDataJSON();
        const manager = mockUsers.find((u) => u.id === body.managerId) || null;
        const newDept = {
          id: `dept_${Date.now()}`,
          name: body.name,
          code: body.code || null,
          email: body.email || null,
          managerId: body.managerId || null,
          manager,
          isActive: true,
          _count: { users: 0, tickets: 0 },
        };
        deptList.push(newDept);
        await route.fulfill({ json: { success: true, data: newDept } });
      } else if (method === "PATCH") {
        const parts = url.pathname.split("/").filter(Boolean);
        const id = parts[parts.length - 1];
        const body = route.request().postDataJSON();
        const dept = deptList.find((d) => d.id === id);
        if (dept) {
          if (body.name !== undefined) dept.name = body.name;
          if (body.code !== undefined) dept.code = body.code;
          if (body.email !== undefined) dept.email = body.email;
          if (body.managerId !== undefined) {
            dept.managerId = body.managerId;
            dept.manager = mockUsers.find((u) => u.id === body.managerId) || null;
          }
        }
        await route.fulfill({ json: { success: true, data: dept } });
      } else if (method === "DELETE") {
        const parts = url.pathname.split("/").filter(Boolean);
        const id = parts[parts.length - 1];
        deptList = deptList.filter((d) => d.id !== id);
        await route.fulfill({ json: { success: true, data: { deleted: true } } });
      } else {
        await route.continue();
      }
    });

    // Navigate to Departments
    await page.goto("/super-admin/departments");
    await page.waitForLoadState("networkidle");

    // 1. Create department
    await page.getByRole("button", { name: "plus Add department" }).click();
    await page.getByLabel("Department name").fill("Quality Assurance");
    await page.getByLabel("Short code").fill("QA");
    await page.getByLabel("Department email").fill("qa@supportmi.test");
    await page.locator(".ant-modal-content .ant-select-selector").click();
    await page.locator(".ant-select-dropdown").getByText("Ananya Sharma").click();
    await page.getByRole("button", { name: "Create" }).click();

    await expect(page.locator("td").getByText("Quality Assurance")).toBeVisible();
    await expect(page.locator("td").getByText("Ananya Sharma")).toBeVisible();

    // 2. Edit department & change manager
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Department name").fill("QA & Automation");
    await page.locator(".ant-modal-content .ant-select-selector").click();
    await page.locator(".ant-select-dropdown").getByText("Vikram Malhotra").click();
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.locator("td").getByText("QA & Automation")).toBeVisible();
    await expect(page.locator("td").getByText("Vikram Malhotra")).toBeVisible();

    // 3. Clear manager
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator(".ant-modal-content .ant-select-clear").click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("td").getByText("QA & Automation")).toBeVisible();
    await expect(page.locator("td").filter({ hasText: "—" }).first()).toBeVisible();

    // 4. Delete department
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete department" }).click();
    await expect(page.locator("td").getByText("QA & Automation")).toHaveCount(0);
  });

  test("2. Branch Manager workflow: assign, change, remove with persistence after refresh", async ({ page }) => {
    let branches = [
      {
        id: "branch_1",
        name: "Pune HQ",
        code: "HQ",
        address: "SB Road",
        managerId: null,
        manager: null,
        isActive: true,
        _count: { users: 0, memberships: 0, tickets: 0 },
      },
    ];
    const mockUsers = [
      { id: "usr_m1", name: "Ananya Sharma" },
      { id: "usr_m2", name: "Vikram Malhotra" },
    ];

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
              permissions: ["branches:read", "branches:write", "agents:read"],
            },
          }),
          _persist: JSON.stringify({ version: -1, rehydrated: true }),
        }),
      );
    });

    await page.route("**/agents/options*", async (route) => {
      await route.fulfill({ json: { success: true, data: mockUsers } });
    });

    await page.route("**/orgStructure/branches**", async (route) => {
      const method = route.request().method();
      const url = new URL(route.request().url());

      if (method === "GET") {
        await route.fulfill({
          json: {
            success: true,
            data: {
              data: [...branches],
              meta: { total: branches.length, page: 1, limit: 10, totalPages: 1 },
            },
          },
        });
      } else if (method === "PATCH") {
        const parts = url.pathname.split("/").filter(Boolean);
        const id = parts[parts.length - 1];
        const body = route.request().postDataJSON();
        const branch = branches.find((b) => b.id === id);
        if (branch) {
          if (body.managerId !== undefined) {
            branch.managerId = body.managerId;
            branch.manager = mockUsers.find((u) => u.id === body.managerId) || null;
          }
        }
        await route.fulfill({ json: { success: true, data: branch } });
      } else {
        await route.continue();
      }
    });

    await page.goto("/super-admin/branches");
    await page.waitForLoadState("networkidle");

    // Assign manager
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator(".ant-modal-content .ant-select-selector").click();
    await page.locator(".ant-select-dropdown").getByText("Ananya Sharma").click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("td").getByText("Ananya Sharma")).toBeVisible();

    // Confirm persistence after page refresh
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("td").getByText("Ananya Sharma")).toBeVisible();

    // Change manager to Vikram Malhotra
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator(".ant-modal-content .ant-select-selector").click();
    await page.locator(".ant-select-dropdown").getByText("Vikram Malhotra").click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("td").getByText("Vikram Malhotra")).toBeVisible();

    // Remove manager
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator(".ant-modal-content .ant-select-clear").click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("td").filter({ hasText: "—" }).first()).toBeVisible();
  });

  test("3. Security: Unauthorized employee blocked from accessing Settings API", async ({ request }) => {
    test.skip(!apiBase, "Configure PLAYWRIGHT_API_URL or VITE_BASE_URL to run live API security checks");

    const apiRes = await request.patch(`${apiBase.replace(/\/$/, "")}/orgStructure/departments/dept_123`, {
      headers: {
        Authorization: "Bearer mock-employee-token-without-permissions",
      },
      data: { name: "Unauthorized Rename" },
    });
    expect([401, 403]).toContain(apiRes.status());
  });

  test("4. Security: Unauthorized employee blocked from accessing Settings URL", async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "persist:root",
        JSON.stringify({
          auth: JSON.stringify({
            token: "valid-e2e-employee-token",
            user: {
              id: "usr_emp_456",
              name: "Standard Agent",
              role: "EMPLOYEE",
              isSystemAdmin: false,
              permissions: ["tickets:read"],
            },
          }),
          _persist: JSON.stringify({ version: -1, rehydrated: true }),
        }),
      );
    });

    await page.goto("/super-admin/settings");
    await page.waitForLoadState("networkidle");
    await expect(page).not.toHaveURL(/\/super-admin\/settings$/);
  });
});
