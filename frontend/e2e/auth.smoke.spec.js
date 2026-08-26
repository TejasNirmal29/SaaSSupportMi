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

  test("logout route clears session UI", async ({ page }) => {
    await page.goto("/auth/logout");
    await expect(page.getByText(/See you again/i)).toBeVisible();
  });

  test("unauthenticated tickets API path is not a public HTML page", async ({
    request,
  }) => {
    const base = process.env.PLAYWRIGHT_API_URL || process.env.VITE_BASE_URL;
    test.skip(!base, "PLAYWRIGHT_API_URL / VITE_BASE_URL not set");
    const res = await request.get(`${base.replace(/\/$/, "")}/agents?page=1&limit=10`);
    expect([401, 403]).toContain(res.status());
    const ct = res.headers()["content-type"] || "";
    expect(ct).toMatch(/json/i);
  });
});
