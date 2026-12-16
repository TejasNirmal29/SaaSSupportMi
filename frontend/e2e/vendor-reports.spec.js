import { expect, test } from "@playwright/test";

async function openReports(page, { enabled = true, canExport = true } = {}) {
  const user = {
    id: "user", name: "Reports Admin", organizationId: "org", role: "ORG_ADMIN",
    isSystemAdmin: false, features: { reports: true, sla: true },
    permissions: ["reports:read", "tickets:read", ...(canExport ? ["reports:export"] : [])],
  };
  await page.addInitScript((sessionUser) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  const metrics = { assignments: 1, tickets: 1, inProgress: 0, completed: 1,
    averageCompletionHours: 2, pendingApprovals: 0 };
  const vendor = { id: "vendor", name: "Acme Services", code: "ACME", isActive: true, ...metrics };
  await page.route("**/api/v1/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const url = new URL(route.request().url());
    let data = [];
    if (url.pathname.endsWith("/auth/me")) data = { user };
    else if (url.pathname.includes("/branches")) data = { branches: [], canViewAll: true };
    else if (url.pathname.endsWith("/reports/capabilities")) data = { vendors: enabled };
    else if (url.pathname.endsWith("/reports/vendors")) {
      data = url.searchParams.has("vendorId")
        ? { type: "detail", vendor, metrics, assignments: { total: 1, data: [{
          id: "assignment", ticket: { id: "ticket", ticketNo: "TKT-001", subject: "Repair", status: "CLOSED" },
          assignedAt: "2026-11-01T00:00:00Z", completedAt: "2026-11-01T02:00:00Z",
          isActive: false, workStatus: "COMPLETED_PENDING_CLOSURE",
        }] } }
        : { type: "list", summary: { ...metrics, totalVendors: 1, activeVendors: 1 },
          data: [vendor], meta: { total: 1, page: 1, limit: 20 } };
    } else if (url.pathname.includes("/reports/")) {
      return route.fulfill({ status: 503, headers, json: { message: "Test placeholder" } });
    }
    return route.fulfill({ status: 200, headers, json: { data } });
  });
  await page.goto("/super-admin/performance");
}

test("vendor tab opens report and assignment history", async ({ page }) => {
  await openReports(page);
  const tabs = page.getByRole("tab");
  await expect(tabs.filter({ hasText: "Vendors" })).toBeVisible();
  await page.getByRole("tab", { name: "Vendors" }).click();
  await expect(page.getByText("Vendor performance")).toBeVisible();
  await page.getByRole("button", { name: "Acme Services" }).click();
  await expect(page.getByText("Assignment history")).toBeVisible();
  await expect(page.getByText("TKT-001")).toBeVisible();
  await page.getByRole("button", { name: "Back to vendors" }).click();
  await expect(page.getByText("Vendor performance")).toBeVisible();
  await expect(page.getByText("Export Vendors")).toBeVisible();
});

test("disabled workflow hides vendors", async ({ page }) => {
  await openReports(page, { enabled: false });
  await expect(page.getByRole("tab", { name: "Users" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Vendors" })).toHaveCount(0);
});

test("report readers without export permission cannot export vendors", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReports(page, { canExport: false });
  await page.getByRole("tab", { name: "Vendors" }).click();
  await expect(page.getByText("Vendor performance")).toBeVisible();
  await expect(page.getByText("Export Vendors")).toHaveCount(0);
});
