import { expect, test } from "@playwright/test";

for (const width of [1280, 390]) {
  test(`MFA backup and lost-authenticator options at ${width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 850 });
    const user = { id: "user", name: "Test User", email: "user@example.test", role: "EMPLOYEE", organizationId: "org", permissions: [] };
    let requested = false, backupSubmitted = false;
    await page.route("**/api/v1/**", async route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = new URL(route.request().url()).pathname;
      let data = [];
      if (path.endsWith("/auth/org/login")) data = { mfaRequired: true, challenge: "test-challenge" };
      else if (path.endsWith("/mfa-recovery/request")) { requested = true; data = { requested: true }; }
      else if (path.endsWith("/security/verify")) {
        backupSubmitted = Boolean(route.request().postDataJSON().backupCode);
        data = { token: "test-token", user };
      } else if (path.endsWith("/auth/me")) data = { user };
      return route.fulfill({ headers, json: { success: true, data } });
    });
    await page.goto("/auth/org");
    await page.getByLabel("Email", { exact: true }).fill("user@example.test");
    await page.getByLabel("Password", { exact: true }).fill("Example123!");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await page.getByRole("button", { name: "Lost authenticator?" }).click();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByRole("dialog", { name: "Verify your sign-in" })).toBeHidden();
    await page.getByLabel("Email", { exact: true }).fill("user@example.test");
    await page.getByLabel("Password", { exact: true }).fill("Example123!");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await page.getByText("Backup code", { exact: true }).click();
    await page.getByRole("textbox", { name: "Backup code", exact: true }).fill("01234567-89abcdef-01234567-89abcdef");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect.poll(() => backupSubmitted).toBe(true);
    await expect(page).toHaveURL(/\/agent\/home/);
  });
}
