import { expect, test } from "@playwright/test";
import { loginAsOrgUser } from "./helpers/auth.js";

test("organization settings exposes Ticket Categories without the legacy catalog", async ({ page }) => {
  await loginAsOrgUser(page);

  await page.goto("/super-admin/settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByText("Service Catalog", { exact: true })).toHaveCount(0);
  const organizationGroup = page.getByRole("button", { name: "My organization" });
  await organizationGroup.hover();
  await expect(page.getByRole("button", { name: "Ticket categories" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/service-catalog-consolidation-settings.png", fullPage: true });

  await page.goto("/super-admin/categories");
  await expect(page).toHaveURL(/\/super-admin\/settings$/);

  await page.getByRole("button", { name: "My organization" }).hover();
  await page.getByRole("button", { name: "Ticket categories" }).click();
  await expect(page.getByRole("heading", { name: "Ticket Categories" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".app-header .ant-avatar").click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "My organization" }).hover();
  await page.getByRole("button", { name: "Ticket categories" }).click();
  await expect(page.getByRole("heading", { name: "Ticket Categories" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/service-catalog-consolidation-mobile.png", fullPage: true });

  await page.setViewportSize({ width: 1440, height: 1000 });
  const categoryName = `Browser catalog ${Date.now()}`;
  await page.getByRole("button", { name: "Add Ticket Category" }).click();
  await page.getByPlaceholder("e.g., Hardware Support").fill(categoryName);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText(categoryName, { exact: true })).toBeVisible();
  const categoryRow = page.getByRole("row").filter({ hasText: categoryName });
  await categoryRow.getByRole("button").first().click();
  await page.getByPlaceholder("e.g., Hardware Support").fill(`${categoryName} Edited`);
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText(`${categoryName} Edited`, { exact: true })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/service-catalog-consolidation-management.png", fullPage: true });
  await page.getByRole("row").filter({ hasText: `${categoryName} Edited` }).getByRole("button").last().click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`${categoryName} Edited`, { exact: true })).toHaveCount(0);
});
