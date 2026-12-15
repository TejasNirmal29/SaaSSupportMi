import { test, expect } from "@playwright/test";

for (const role of ["PLATFORM_SUPER_ADMIN", "ORG_ADMIN", "EMPLOYEE"]) {
  for (const width of [390, 1280]) {
    test(`${role} enrollment and disable at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      let enabled = false;
      const calls = [];
      await page.route("**/api/auth/security**", async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (request.method() === "GET") return route.fulfill({ json: { success: true, data: { enabled, canSetup: true } } });
        const body = request.postDataJSON(); calls.push(body);
        if (body.action === "setup") return route.fulfill({ json: { success: true, data: {
          uri: "otpauth://totp/SupportMI:test%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=SupportMI",
          secret: "JBSWY3DPEHPK3PXP", setupId: "a".repeat(64), expiresAt: new Date(Date.now() + 600000).toISOString(),
        } } });
        if (body.action === "enable") enabled = true;
        if (body.action === "disable") enabled = false;
        return route.fulfill({ json: { success: true, data: { enabled, token: "rotated-token" } } });
      });
      await page.goto(`/mfa-tests/?role=${role}`);
      await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Set up authenticator" }).click();
      await page.getByLabel("Current password").fill("password");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("img", { name: "Authenticator setup QR code" })).toBeVisible();
      await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
      await page.getByLabel("Six-digit authenticator code").fill("123456");
      await page.getByRole("button", { name: "Verify and enable" }).click();
      await expect(page.getByText("Enabled", { exact: true })).toBeVisible();
      await expect(page.getByText("JBSWY3DPEHPK3PXP")).toHaveCount(0);
      await page.getByRole("button", { name: "Disable MFA" }).click();
      await page.getByRole("dialog").getByLabel("Current password").fill("password");
      await page.getByRole("dialog").getByLabel("Authenticator code").fill("654321");
      await page.getByRole("dialog").getByRole("button", { name: "Disable MFA" }).click();
      await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
      expect(calls.map(c => c.action)).toEqual(["setup", "enable", "disable"]);
      expect(calls[1].setupId).toBe("a".repeat(64));
    });
  }
}
test("plan restriction prevents enrollment", async ({ page }) => {
  await page.route("**/api/auth/security", route => route.fulfill({ json: { success: true, data: { enabled: false, canSetup: false } } }));
  await page.goto("/mfa-tests/?role=EMPLOYEE");
  await expect(page.getByText("Authenticator setup is unavailable on your current plan.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up authenticator" })).toHaveCount(0);
});

test("copy and cancel pending setup", async ({ page }) => {
  let cancelled;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copiedKey = text; } } });
  });
  await page.route("**/api/auth/security**", async route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { success: true, data: { enabled: false, canSetup: true } } });
    const body = route.request().postDataJSON();
    if (body.action === "setup") return route.fulfill({ json: { success: true, data: {
      uri: "otpauth://totp/SupportMI:test?secret=JBSWY3DPEHPK3PXP&issuer=SupportMI",
      secret: "JBSWY3DPEHPK3PXP", setupId: "b".repeat(64), expiresAt: new Date(Date.now() + 600000).toISOString(),
    } } });
    cancelled = body.setupId;
    return route.fulfill({ json: { success: true, data: { cancelled: true } } });
  });
  await page.goto("/mfa-tests/");
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await page.getByRole("dialog").getByLabel("Current password").fill("password");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Copy key" }).click();
  expect(await page.evaluate(() => window.copiedKey)).toBe("JBSWY3DPEHPK3PXP");
  await page.getByRole("button", { name: "Cancel setup" }).click();
  await expect(page.getByRole("img", { name: "Authenticator setup QR code" })).toHaveCount(0);
  expect(cancelled).toBe("b".repeat(64));
});
