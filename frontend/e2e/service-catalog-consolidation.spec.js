import { expect, test } from "@playwright/test";

const orgSlug = process.env.CATALOG_TEST_ORG_SLUG;
const email = process.env.CATALOG_TEST_EMAIL;
const password = process.env.CATALOG_TEST_PASSWORD;

async function captureEvidence(page, path) {
  try {
    await page.screenshot({ path, animations: "disabled", timeout: 3000 });
  } catch (error) {
    test.info().attach("screenshot-capture-warning.txt", {
      body: `Optional screenshot ${path} could not be captured: ${String(error)}`,
      contentType: "text/plain",
    });
  }
}

test("organization settings exposes Ticket Categories without the legacy catalog", async ({ page }) => {
  test.skip(!orgSlug || !email || !password, "Isolated catalog test account is not configured");

  await page.goto(`/auth/org/${orgSlug}`);
  await page.getByPlaceholder("Work Email").fill(email);
  await page.getByPlaceholder("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/super-admin\/home/);

  await page.goto("/super-admin/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("Service Catalog", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Ticket Categories", { exact: true })).toBeVisible();
  await captureEvidence(page, "e2e/screenshots/service-catalog-consolidation-settings.png");

  await page.goto("/super-admin/categories");
  await expect(page).toHaveURL(/\/super-admin\/settings$/);

  await page.locator(".ant-card").filter({ hasText: "Manage the categories used on tickets and canned responses" }).click();
  await expect(page).toHaveURL(/\/super-admin\/ticket-categories$/);
  await expect(page.getByRole("heading", { name: "Ticket Categories" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".app-header .ant-avatar").click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.locator(".ant-card").filter({ hasText: "Manage the categories used on tickets and canned responses" }).click();
  await expect(page).toHaveURL(/\/super-admin\/ticket-categories$/);
  await expect(page.getByRole("heading", { name: "Ticket Categories" })).toBeVisible();
  await captureEvidence(page, "e2e/screenshots/service-catalog-consolidation-mobile.png");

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
  await captureEvidence(page, "e2e/screenshots/service-catalog-consolidation-management.png");
  await page.getByRole("row").filter({ hasText: `${categoryName} Edited` }).getByRole("button").last().click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`${categoryName} Edited`, { exact: true })).toHaveCount(0);
});
