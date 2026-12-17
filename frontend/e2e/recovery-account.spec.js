import { expect, test } from "@playwright/test";

for (const scenario of [
  { role: "ORG_ADMIN", portal: "super-admin", width: 1280, height: 900 },
  { role: "EMPLOYEE", portal: "agent", width: 390, height: 844 },
]) {
  test(`recovery enrollment for ${scenario.role} at ${scenario.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    const user = { id: "user", name: "Test User", email: "primary@example.test", role: scenario.role,
      organizationId: "org", permissions: ["settings:read", "dashboard:read"] };
    await page.addInitScript(u => sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: u }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    })), user);
    let verified = false;
    await page.route("**/api/v1/**", async route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = new URL(route.request().url()).pathname;
      let data = { data: [], meta: {} };
      if (path.endsWith("/auth/me")) data = { user };
      else if (path.endsWith("/public/plans")) data = [];
      else if (path.endsWith("/branches")) data = { branches: [] };
      else if (path.endsWith("/auth/security/recovery")) data = { primaryEmail: user.email,
        verified, recoveryEmail: verified ? "backup@example.test" : null, mfaEnabled: false, adminReminder: scenario.role === "ORG_ADMIN" };
      else if (path.endsWith("/auth/security/recovery/request")) data = { challengeId: "challenge", resendAfterSeconds: 30 };
      else if (path.endsWith("/auth/security/recovery/verify")) { verified = true; data = { verified: true }; }
      return route.fulfill({ headers, json: { success: true, data } });
    });
    await page.goto(`/${scenario.portal}/settings?section=recovery`);
    await expect(page.getByText("Recover your account", { exact: true }).first()).toBeVisible();
    if (scenario.role === "ORG_ADMIN") await expect(page.getByText("Administrator recovery setup required")).toBeVisible();
    await page.getByRole("button", { name: "Set recovery email" }).click();
    await page.getByLabel("Recovery email address").fill("backup@example.test");
    await page.getByLabel("Confirm your password").fill("Example123!");
    await page.getByRole("button", { name: "Send verification code" }).click();
    await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
    await page.getByLabel("Verification code").fill("123456");
    await page.getByRole("button", { name: "Verify and save" }).click();
    await expect(page.getByText("backup@example.test")).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  });
}
