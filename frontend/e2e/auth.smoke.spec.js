import { test, expect } from "@playwright/test";

test.describe("auth smoke", () => {
  test("login hub shows organization and platform options", async ({ page }) => {
    await page.goto("/auth/login");
    await expect(page.getByRole("button", { name: /Organization Login/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Super Admin/i })).toBeVisible();
  });

  test("organization login form has slug field", async ({ page }) => {
    await page.goto("/auth/org");
    await expect(page.getByPlaceholder(/acme-support/i)).toBeVisible();
    await expect(page.getByText(/lowercase letters, numbers, and hyphens/i)).toBeVisible();
    await expect(page.getByPlaceholder(/Work Email/i)).toBeVisible();
  });
});
