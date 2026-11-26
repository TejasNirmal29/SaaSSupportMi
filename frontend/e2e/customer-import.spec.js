import { test, expect } from "@playwright/test";

test("customer import upload, correct, confirm and show results", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "isolated-e2e-token", user: { role: "ORG_ADMIN", isSystemAdmin: true, permissions: ["contacts:read", "contacts:write"] } }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  });
  await page.route("**/customers**", async (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/import/preview")) {
      await route.fulfill({ json: { success: true, data: {
        headers: ["Company Name", "City", "Office Address", "Google Maps Link", "Contact Person Name", "Mobile Number", "Email Address"],
        rawRows: [{ rowNumber: 2, values: ["Asha & Sons", "Pune", "", "", "Asha Mehta", "bad", "asha@example.com"], issues: [] }],
        suggestedMapping: ["companyName", "city", "address", "gmapLink", "pocName", "pocPhone", "pocEmail"],
        mappingNeeded: false, warnings: [],
        rows: [{ rowNumber: 2, data: { companyName: "Asha & Sons", city: "Pune", address: "", gmapLink: "", pocName: "Asha Mehta", pocPhone: "bad", pocEmail: "asha@example.com" }, status: "invalid", errors: [{ field: "pocPhone", message: "Must be a valid Indian mobile number" }], possibleDuplicate: false, parserIssues: [] }],
        summary: { total: 1, valid: 0, invalid: 1, possibleDuplicates: 0 },
      } } });
    } else if (url.pathname.endsWith("/import/validate")) {
      const { rows } = route.request().postDataJSON();
      const row = rows[0];
      await route.fulfill({ json: { success: true, data: { rows: [{ rowNumber: row.rowNumber, data: { ...row, address: row.address ?? "", gmapLink: row.gmapLink ?? "" }, normalized: { companyName: row.companyName, city: row.city, address: undefined, gmapLink: undefined, pocName: row.pocName, pocPhone: "9876543210", pocEmail: row.pocEmail }, status: "valid", errors: [], possibleDuplicate: false, parserIssues: [] }], summary: { total: 1, valid: 1, invalid: 0, possibleDuplicates: 0 } } } });
    } else if (url.pathname.endsWith("/import")) {
      await route.fulfill({ json: { success: true, data: { processed: 1, imported: 1, contactsCreated: 1, possibleDuplicates: 0, invalid: 0, failed: 0, rows: [{ rowNumber: 2, status: "imported", customerId: "CUS-0001" }], replayed: false } } });
    } else if (url.pathname.endsWith("/customers") || url.pathname === "/api/v1/customers") {
      await route.fulfill({ json: { success: true, data: { data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } } } });
    } else await route.continue();
  });
  await page.goto("/super-admin/customers");
  await page.getByRole("button", { name: "Import Customers" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "customers.csv", mimeType: "text/csv", buffer: Buffer.from("Company Name,City,Office Address,Google Maps Link,Contact Person Name,Mobile Number,Email Address\nAsha & Sons,Pune,,,Asha Mehta,bad,asha@example.com") });
  await expect(page.getByText("customers.csv is ready to review.")).toBeVisible();
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByText("Invalid (1)")).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByPlaceholder("Mobile Number (required)").fill("+91 98765-43210");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("Valid", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Confirm import 1 customer" }).click();
  await expect(page.getByText("Customer import finished")).toBeVisible();
  await expect(page.getByText("Customers created: 1")).toBeVisible();
});
