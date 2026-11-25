import { test, expect } from "@playwright/test";

const api = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:5000/api/v1";

async function installAuthenticatedAdmin(page, request) {
  const login = await request.post(`${api}/auth/org/login`, {
    data: {
      orgSlug: process.env.E2E_ORG_SLUG,
      email: process.env.E2E_ADMIN_EMAIL,
      password: process.env.E2E_ADMIN_PASSWORD,
    },
  });
  expect(login.ok(), "synthetic organization administrator must authenticate").toBeTruthy();
  const { token, user } = (await login.json()).data;
  await page.addInitScript(({ token: sessionToken, user: sessionUser }) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: sessionToken, user: sessionUser, clockLog: null, clockedIn: false }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, { token, user });
}

test.describe("Targeted Acceptance Verification: Department, Branch & Settings", () => {
  test("1. Full browser lifecycle: create dept, assign manager, edit, change manager, clear manager, delete", async ({ page, request }) => {
    let deptList = [];
    const mockUsers = [
      { id: process.env.E2E_MANAGER_ONE_ID, name: "Ananya Sharma" },
      { id: process.env.E2E_MANAGER_TWO_ID, name: "Vikram Malhotra" },
    ];

    await installAuthenticatedAdmin(page, request);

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

  test("2. Branch Manager workflow: assign, change, remove with persistence after refresh", async ({ page, request }) => {
    let branches = [
      {
        id: process.env.E2E_BRANCH_ID,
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
      { id: process.env.E2E_MANAGER_ONE_ID, name: "Ananya Sharma" },
      { id: process.env.E2E_MANAGER_TWO_ID, name: "Vikram Malhotra" },
    ];

    await installAuthenticatedAdmin(page, request);

    await page.route("**/agents/options*", async (route) => {
      await route.fulfill({ json: { success: true, data: mockUsers } });
    });

    await page.route("**/orgStructure/branches**", async (route) => {
      const method = route.request().method();
      const url = new URL(route.request().url());

      if (method === "GET") {
        if (url.pathname.endsWith("/branches/me")) {
          await route.fulfill({
            json: {
              success: true,
              data: { branches, canViewAll: true, primaryBranchId: branches[0]?.id ?? null, defaultBranchId: branches[0]?.id ?? null },
            },
          });
          return;
        }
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

  test("3. A real employee cannot change a department; anonymous requests are unauthorized", async ({ page, request }) => {
    const orgSlug = process.env.E2E_ORG_SLUG;
    const departmentId = process.env.E2E_DEPARTMENT_ID;
    expect(orgSlug, "isolated E2E organization fixture is required").toBeTruthy();
    expect(departmentId, "isolated E2E department fixture is required").toBeTruthy();

    const anonymous = await request.patch(`${api}/orgStructure/departments/${departmentId}`, {
      data: { name: "Anonymous Rename" },
    });
    expect(anonymous.status()).toBe(401);

    const employeeLogin = await request.post(`${api}/auth/org/login`, {
      data: {
        orgSlug,
        email: process.env.E2E_EMPLOYEE_EMAIL,
        password: process.env.E2E_EMPLOYEE_PASSWORD,
      },
    });
    expect(employeeLogin.ok()).toBeTruthy();
    const employeeSession = await employeeLogin.json();
    const employeeToken = employeeSession.data.token;

    const adminLogin = await request.post(`${api}/auth/org/login`, {
      data: {
        orgSlug,
        email: process.env.E2E_ADMIN_EMAIL,
        password: process.env.E2E_ADMIN_PASSWORD,
      },
    });
    expect(adminLogin.ok()).toBeTruthy();
    const adminSession = await adminLogin.json();
    const adminHeaders = { Authorization: `Bearer ${adminSession.data.token}` };
    const beforeResponse = await request.get(`${api}/orgStructure/departments`, { headers: adminHeaders });
    expect(beforeResponse.ok()).toBeTruthy();
    const beforeRows = (await beforeResponse.json()).data.data;
    const beforeDepartment = beforeRows.find((department) => department.id === departmentId);
    expect(beforeDepartment).toBeTruthy();

    const apiRes = await request.patch(`${api}/orgStructure/departments/${departmentId}`, {
      headers: { Authorization: `Bearer ${employeeToken}` },
      data: { name: "Unauthorized Rename" },
    });
    expect(apiRes.status()).toBe(403);

    const afterResponse = await request.get(`${api}/orgStructure/departments`, { headers: adminHeaders });
    expect(afterResponse.ok()).toBeTruthy();
    const afterRows = (await afterResponse.json()).data.data;
    expect(afterRows.find((department) => department.id === departmentId).name).toBe(beforeDepartment.name);

    // 2. Browser navigation: employee accessing /super-admin/settings directly
    await page.addInitScript(({ token, user }) => {
      sessionStorage.setItem(
        "persist:root",
        JSON.stringify({
          auth: JSON.stringify({
            token,
            user,
          }),
          _persist: JSON.stringify({ version: -1, rehydrated: true }),
        }),
      );
    }, { token: employeeToken, user: employeeSession.data.user });

    await page.goto("/super-admin/settings");
    await page.waitForLoadState("networkidle");
    await expect(page).not.toHaveURL(/\/super-admin\/settings$/);
  });
});
