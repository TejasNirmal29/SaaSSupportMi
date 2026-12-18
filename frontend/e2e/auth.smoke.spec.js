import { test, expect } from "@playwright/test";

test.describe("organization sign in", () => {
  test("public login uses email and password and hides platform entry", async ({ page }) => {
    await page.goto("/auth/login");
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Super Admin/i })).toHaveCount(0);
    await expect(page.getByLabel(/Organization slug/i)).toHaveCount(0);
  });

  test("shows matching organizations before MFA", async ({ page }) => {
    await page.route("**/auth/org/login", async route => {
      expect(route.request().postDataJSON()).toEqual({ email: "user@example.test", password: "Example123!" });
      await route.fulfill({ json: { success: true, data: {
        organizationSelectionRequired: true, challenge: "test-challenge",
        organizations: [{ userId: "a", name: "Company A", role: "Admin" }, { userId: "b", name: "Company B", role: "Agent" }],
      } } });
    });
    await page.route("**/auth/org/select", async route => {
      expect(route.request().postDataJSON()).toEqual({ challenge: "test-challenge", userId: "b" });
      await route.fulfill({ json: { success: true, data: { mfaRequired: true, challenge: "mfa-challenge" } } });
    });
    await page.goto("/auth/org");
    await page.getByLabel("Email", { exact: true }).fill("user@example.test");
    await page.getByLabel("Password", { exact: true }).fill("Example123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByText("Select your organization")).toBeVisible();
    await page.getByRole("button", { name: "Company B — Agent" }).click();
    await expect(page.getByRole("dialog").getByText("Verify your sign-in")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Authenticator code" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
  });

  test("password reset requests email only", async ({ page }) => {
    await page.goto("/auth/forgot-password");
    await expect(page.getByLabel(/Email Address/i)).toBeVisible();
    await expect(page.getByLabel(/Organization slug/i)).toHaveCount(0);
  });

  test("mobile sign in fits the viewport", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/auth/org");
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test("dedicated platform login remains available", async ({ page }) => {
    await page.goto("/auth/platform");
    await expect(page.getByText("Super Admin Login")).toBeVisible();
  });

  test("logout route clears session UI", async ({ page }) => {
    await page.goto("/auth/logout");
    await expect(page.getByText(/See you again/i)).toBeVisible();
  });

  test("unauthenticated tickets API is protected", async ({ request }) => {
    const base = process.env.PLAYWRIGHT_API_URL || process.env.VITE_BASE_URL;
    test.skip(!base, "PLAYWRIGHT_API_URL / VITE_BASE_URL not set");
    const res = await request.get(`${base.replace(/\/$/, "")}/agents?page=1&limit=10`);
    expect([401, 403]).toContain(res.status());
    expect(res.headers()["content-type"] || "").toMatch(/json/i);
  });
});
