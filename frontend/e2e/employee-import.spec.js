import { test, expect } from "@playwright/test";
import { installSession, loginAsTestOrgUser } from "./helpers/auth.js";

test("employee import upload, map, correct, confirm and show results", async ({ page, request }) => {
  await installSession(page, await loginAsTestOrgUser(request));
  page.on("pageerror", (error) => console.log("employee import page error", error.message));
  page.on("response", (response) => {
    if (response.url().includes("/api/v1/") && response.status() >= 400) {
      console.log("employee import API error", response.status(), new URL(response.url()).pathname);
    }
  });
  await page.route("**/agents**", async (route) => {
    if (!["xhr", "fetch"].includes(route.request().resourceType())) return route.continue();
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/import/preview")) {
      await route.fulfill({ json: { success: true, data: { headers: ["Employee Name", "Contact Number", "Official Email"], rows: [{ rowNumber: 2, values: { "Employee Name": "Asha Mehta", "Contact Number": "bad", "Official Email": "asha@example.com" } }], warnings: [] } } });
    } else if (url.pathname.endsWith("/import/validate")) {
      const body = route.request().postDataJSON();
      const rec = body.records[0];
      const phone = String(rec.phone ?? "").replace(/\D/g, "").slice(-10);
      const valid = /^[6-9]\d{9}$/.test(phone);
      await route.fulfill({ json: { success: true, data: { summary: { total: 1, valid: Number(valid), invalid: Number(!valid), duplicates: 0, existing: 0 }, rows: [{ rowNumber: 2, values: rec, normalized: { ...rec, phone }, status: valid ? "valid" : "invalid", issues: valid ? [] : ["Enter a valid Indian mobile number"] }] } } });
    } else if (url.pathname.endsWith("/import")) {
      await route.fulfill({ json: { success: true, data: { summary: { total: 1, valid: 1, invalid: 0, duplicates: 0, existing: 0, imported: 1, skipped: 0, invitationSent: 1, invitationFailed: 0 }, rows: [{ rowNumber: 2, imported: true, issues: [] }], invitationFailures: [] } } });
    } else if (url.pathname.includes("/agents")) {
      await route.fulfill({ json: { success: true, data: { data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } } } });
    } else await route.continue();
  });
  await page.route("**/orgRoles**", route => route.fulfill({ json: { success: true, data: [{ id: "role-agent", name: "Support Agent", slug: "agent", baseRole: "EMPLOYEE", portalAccess: true }] } }));
  await page.route("**/orgStructure/branches**", route => route.fulfill({ json: { success: true, data: [{ id: "branch-hq", name: "Head Office", code: "HQ", isActive: true }] } }));
  await page.goto("/super-admin/agents");
  await page.getByRole("button", { name: "Import employees" }).click();
  await page.locator("input[type=file]").setInputFiles({ name: "employees.csv", mimeType: "text/csv", buffer: Buffer.from("name,phone,email\nAsha Mehta,bad,asha@example.com") });
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByText("INVALID", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByPlaceholder("Mobile Number").fill("+91 98765-43210");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("VALID", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Import 1 valid employees" }).click();
  await expect(page.getByText("Import complete")).toBeVisible();
  await expect(page.getByText("invitationSent: 1")).toBeVisible();
});
