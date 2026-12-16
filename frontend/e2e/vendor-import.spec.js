import { expect, test } from "@playwright/test";

async function openVendors(page, write = true) {
  const user = { id: "user", name: "Test Admin", role: "ORG_ADMIN", organizationId: "org",
    isSystemAdmin: false, permissions: ["vendors:read", ...(write ? ["vendors:write"] : [])] };
  await page.addInitScript(u => sessionStorage.setItem("persist:root", JSON.stringify({
    auth: JSON.stringify({ token: "test-token", user: u }),
    _persist: JSON.stringify({ version: -1, rehydrated: true }),
  })), user);
  await page.route("**/api/v1/**", async route => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/auth/me")) data = { user };
    else if (path.includes("/branches")) data = { branches: [], canViewAll: true };
    else if (path.endsWith("/vendors/import/preview")) data = {
      headers: ["Vendor Code", "Vendor Name", "Contact Person", "Primary Email"],
      suggestedMapping: ["code", "name", "contactPerson", "email"], mappingNeeded: false, warnings: [],
      rawRows: [{ rowNumber: 2, values: ["V1", "Acme", "Asha", "a@example.test"], issues: [] }],
    };
    else if (path.endsWith("/vendors/import/validate")) {
      const body = route.request().postDataJSON();
      data = { rows: body.rows.map(r => ({ rowNumber: r.rowNumber, status: "valid", errors: [], warnings: [],
        parserIssues: [], data: { code: r.code, name: r.name, contactPerson: r.contactPerson, email: r.email } })) };
    } else if (path.endsWith("/vendors/import")) {
      const body = route.request().postDataJSON();
      data = { processed: body.rows.length, imported: 1, skipped: 0, failed: 0,
        rows: [{ rowNumber: 2, status: "created", message: "Vendor created." }] };
    }
    return route.fulfill({ status: 200, headers, json: { success: true, data } });
  });
  await page.goto("/super-admin/vendors");
}

test("upload, review, edit and import vendors", async ({ page }) => {
  await openVendors(page);
  await page.getByRole("button", { name: "Import Vendors" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "vendors.csv", mimeType: "text/csv",
    buffer: Buffer.from("Vendor Code,Vendor Name,Contact Person,Primary Email\nV1,Acme,Asha,a@example.test"),
  });
  await expect(page.getByText("vendors.csv")).toBeVisible();
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByText("Valid: 1")).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Vendor Name *").fill("Acme Updated");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("Acme Updated")).toBeVisible();
  await page.getByRole("button", { name: "Confirm import 1 vendors" }).click();
  await expect(page.getByText("Vendor import finished")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
});

test("read-only users cannot import", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openVendors(page, false);
  await expect(page.getByRole("heading", { name: "Vendors" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import Vendors" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add Vendor" })).toHaveCount(0);
});
