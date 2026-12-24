import { test, expect } from "@playwright/test";
import { loginAsOrgUser } from "./helpers/auth.js";

const roles = [
  { label: "organization admin", email: "admin@igi-demo.local", path: "/super-admin/tickets/qa-rate-limit" },
  { label: "restricted employee", email: "pune.rep@igi-demo.local", path: "/agent/tickets/qa-rate-limit" },
];

for (const role of roles) {
  test(`${role.label} sees a retry message for a rate-limited ticket request`, async ({ page }) => {
    await loginAsOrgUser(page, { email: role.email });
    await page.route("**/api/v1/tickets/qa-rate-limit", (route) => route.fulfill({
      status: 429,
      contentType: "application/json",
      json: {
        success: false,
        code: "TOO_MANY_REQUESTS",
        message: "Too many requests. Please try again after the rate limit window resets.",
        retryAfter: 37,
      },
      headers: { "Retry-After": "37" },
    }));

    await page.goto(role.path);
    await expect(page.getByText("Unable to load ticket", { exact: true })).toBeVisible();
    await expect(page.getByText("Too many requests. Please try again in about 37 seconds.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ticket Not Found" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });
}
