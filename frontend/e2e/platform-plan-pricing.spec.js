import { expect, test } from "@playwright/test";

const plans = [
  { id: "business", code: "BUSINESS", name: "Business", isActive: true, isPublic: true, monthlyPriceInr: 2499,
    prices: [
      { id: "m", currency: "INR", billingInterval: "monthly", amount: 2499, razorpayPlanId: "plan_month" },
      { id: "y", currency: "INR", billingInterval: "yearly", amount: 28488.6, razorpayPlanId: "plan_year" },
    ] },
  { id: "custom", code: "CUSTOMIZE", name: "Customize", isActive: true, isPublic: false, prices: [] },
  { id: "legacy", code: "ENT_OLD", name: "Enterprise-Cedarpoint", isActive: true, isPublic: false, prices: [] },
];

async function mockPlatform(page, assignments, creations) {
  const user = { id: "operator", name: "Platform Admin", role: "PLATFORM_SUPER_ADMIN", isSystemAdmin: true };
  await page.addInitScript((sessionUser) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  await page.route("**/api/v1/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, PATCH, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/assign-plan") && assignments) assignments.push(route.request().postDataJSON());
    if (path.endsWith("/platform/organizations") && route.request().method() === "POST" && creations) {
      creations.push(route.request().postDataJSON());
    }
    const yearly = url.searchParams.get("billingInterval") === "yearly";
    const base = yearly ? 28488.6 : 2499;
    const tax = yearly ? 5127.95 : 449.82;
    const data = path.endsWith("/auth/me") ? { user } : path.endsWith("/platform/plans") ? plans
      : path.endsWith("/platform/plan-price-preview") ? {
        taxableAmount: base, taxAmount: tax, grossAmount: Math.round((base + tax) * 100) / 100,
        taxRateBps: 1800, taxJurisdiction: "IN",
      }
      : path.endsWith("/platform/organizations/org-test") ? {
        id: "org-test", name: "Example", slug: "example", status: "ACTIVE", plan: plans[0],
        billingCountry: "IN",
        subscription: { status: "active", billingInterval: "monthly", currency: "INR" }, users: [],
      } : [];
    return route.fulfill({ status: 200, headers, json: { success: true, data } });
  });
}

test("platform catalog displays monthly and annual prices", async ({ page }) => {
  await mockPlatform(page);
  await page.goto("/platform/plans");
  await expect(page.getByText(/2,499\.00 \/ month/)).toBeVisible();
  await expect(page.getByText(/28,488\.60 \/ year/)).toBeVisible();
});

test("assigns yearly checkout with an explicit force override", async ({ page }) => {
  const assignments = [];
  await mockPlatform(page, assignments);
  await page.goto("/platform/companies/org-test");
  await page.getByRole("button", { name: "Assign Plan & Validity" }).click();
  await page.getByLabel("Billing period").press("ArrowDown");
  await page.getByText(/Yearly · 12 months/).click();
  await expect(page.getByText(/33,616\.55 \/ year/)).toBeVisible();
  await expect(page.getByLabel("Billing mode")).toHaveCount(0);
  await page.getByRole("switch", { name: "Force plan override" }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect.poll(() => assignments).toEqual([expect.objectContaining({
    planCode: "BUSINESS", billingInterval: "yearly", currency: "INR",
    billingMode: "unpaid", forcePlanOverride: true,
  })]);
});

test("organization creation selects yearly terms and hides legacy offers", async ({ page }) => {
  await mockPlatform(page);
  await page.goto("/platform/companies/new");
  await page.getByLabel("Plan", { exact: true }).press("ArrowDown");
  await expect(page.getByText("Business", { exact: true })).toBeVisible();
  await expect(page.getByText(/Monthly ₹2,499\.00 · Yearly ₹28,488\.60/)).toBeVisible();
  await expect(page.getByText(/Enterprise-Cedarpoint/)).toHaveCount(0);
  await page.getByText("Business", { exact: true }).click();
  await page.getByLabel("Billing period").press("ArrowDown");
  await page.getByText(/Yearly · 12 months/).click();
  await expect(page.getByText("₹28,488.60", { exact: true })).toBeVisible();
  await expect(page.getByText(/5,127\.95/)).toBeVisible();
  await expect(page.getByText(/33,616\.55/)).toBeVisible();
  await expect(page.getByLabel("Currency")).toHaveCount(0);
  await expect(page.getByLabel("Billing mode")).toHaveCount(0);
  await page.getByLabel("Plan", { exact: true }).press("ArrowDown");
  await page.getByText("Customize", { exact: true }).click();
  await expect(page.getByLabel("Validity end date")).toBeVisible();
  await expect(page.getByLabel("Billing period")).toHaveCount(0);
  await expect(page.getByText("Price summary")).toHaveCount(0);
});

for (const custom of [false, true]) {
  test(`creates an organization with automatic ${custom ? "managed" : "checkout"} terms`, async ({ page }) => {
    const creations = [];
    await mockPlatform(page, undefined, creations);
    await page.goto("/platform/companies/new");
    await page.getByLabel("Organization name").fill("Example Company");
    await page.getByLabel("Slug").fill("example-company");
    await page.getByLabel("Plan", { exact: true }).press("ArrowDown");
    await page.getByText(custom ? "Customize" : "Business", { exact: true }).click();
    if (!custom) {
      await page.getByLabel("Billing period").press("ArrowDown");
      await page.getByText(/Yearly · 12 months/).click();
    } else {
      await expect(page.getByLabel("Validity end date")).toBeVisible();
    }
    await page.getByLabel("Admin name").fill("Example Admin");
    await page.getByLabel("Admin email").fill("admin@example.test");
    await page.getByLabel("Admin phone").fill("9876543210");
    await page.getByLabel("Admin password").fill("Example123!");
    await page.getByRole("button", { name: "Create Organization" }).click();
    await expect.poll(() => creations).toEqual([expect.objectContaining({
      planCode: custom ? "CUSTOMIZE" : "BUSINESS", currency: "INR", billingCountry: "IN",
      billingMode: custom ? "platform_managed" : "unpaid", billingInterval: custom ? "monthly" : "yearly",
      subscriptionEndsOn: custom ? expect.any(String) : null,
    })]);
  });
}
