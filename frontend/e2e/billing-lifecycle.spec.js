import { expect, test } from "@playwright/test";

async function openBilling(page, { primary = true, status = "trialing", includeEnterprise = false, inPlaceRequests, businessCurrent = false, billingOnly = false, cancelled = false, renewalScheduled = false, quotaReconciliation = false } = {}) {
  const user = { id: "admin", name: "Billing Admin", organizationId: "org", role: "ORG_ADMIN",
    isSystemAdmin: primary, billingOnly, features: {}, permissions: [] };
  await page.addInitScript((sessionUser) => {
    sessionStorage.setItem("persist:root", JSON.stringify({
      auth: JSON.stringify({ token: "test-token", user: sessionUser }),
      _persist: JSON.stringify({ version: -1, rehydrated: true }),
    }));
  }, user);
  const end = new Date(Date.now() + (["trialing", "active"].includes(status) ? 10 : -10) * 86400000).toISOString();
  const plan = { id: "basic", code: "BASIC", name: "Basic", sortOrder: 1, trialDays: 30, prices: [
    { currency: "INR", billingInterval: "monthly", amount: 1000 },
    { currency: "INR", billingInterval: "yearly", amount: 11400 },
  ] };
  const business = { ...plan, id: "business", code: "BUSINESS", name: "Business", sortOrder: 2 };
  const assignedPlan = businessCurrent ? business : plan;
  const subscription = { status, plan: assignedPlan, currency: "INR", billingInterval: "monthly",
    cancelAtCycleEnd: cancelled,
    razorpaySubscriptionId: status === "active" ? "sub_org" : "trial_org", paymentMethod: status === "active" ? "card" : "complimentary_trial",
    trialEndsAt: status === "active" ? null : end, currentEnd: end, taxableAmount: 1000, taxRateBps: 1800, taxAmount: 180, grossAmount: 1180 };
  const enterprise = { id: "enterprise", code: "ENTERPRISE", name: "Enterprise", sortOrder: 3, prices: [
    { currency: "INR", billingInterval: "monthly", amount: 10000, taxableAmount: 10000, taxRateBps: 1800, taxAmount: 1800, grossAmount: 11800 },
    { currency: "INR", billingInterval: "yearly", amount: 114000, taxableAmount: 114000, taxRateBps: 1800, taxAmount: 20520, grossAmount: 134520 },
  ] };
  await page.route("**/api/v1/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path.endsWith("/orgPlan/billing/plan-change") && inPlaceRequests) {
      const body = route.request().postDataJSON();
      inPlaceRequests.push(body);
      data = body.confirmInPlaceOperationId ? { status: "completed" } : {
        inPlaceReview: true, operationId: "op_1", amountToday: 100, baseAmountToday: 100, taxAmountToday: 0,
        recurringPrice: 10000, recurringTax: 1800, recurringGrossAmount: 11800, currency: "INR",
        billingInterval: "monthly", effectiveAt: end, plan: enterprise,
      };
    } else if (path.endsWith("/auth/me")) data = { user };
    else if (path.endsWith("/orgPlan/billing")) data = { subscription, assignedPlan, invoices: [], operations: quotaReconciliation
      ? [{ operation: "checkout_reconciliation", status: "reconciliation_required", quotaViolations: [{ resource: "Customers", used: 11, limit: 10 }] }]
      : renewalScheduled ? [{ operation: "renewal", status: "authorized", startAt: end, amount: 1180, currency: "INR", billingInterval: "monthly" }] : [] };
    else if (path.endsWith("/orgPlan/billing/plans") || path.endsWith("/public/plans")) data = businessCurrent
      ? [plan, business, enterprise] : includeEnterprise ? [plan, enterprise] : [plan];
    else if (path.includes("/branches")) data = { branches: [], canViewAll: true };
    return route.fulfill({ status: 200, headers, json: { success: true, data } });
  });
  await page.goto(billingOnly ? "/super-admin/home" : "/super-admin/billing");
}

test("captured checkout over quota warns against paying again", async ({ page }) => {
  await openBilling(page, { status: "expired", businessCurrent: true, quotaReconciliation: true });
  await expect(page.getByText("Payment received. Plan activation needs review.")).toBeVisible();
  await expect(page.getByText("Customers — 11 / 10")).toBeVisible();
  await expect(page.getByText(/Do not pay again/)).toBeVisible();
});

test("scheduled renewal replaces the cancellation notice", async ({ page }) => {
  await openBilling(page, { status: "active", businessCurrent: true, cancelled: true, renewalScheduled: true });
  await expect(page.getByText(/Business renews .*Access continues through/)).toBeVisible();
  await expect(page.getByText("Your plan remains available until the current period ends.")).toHaveCount(0);
});

test("cancelled renewal still explains remaining access", async ({ page }) => {
  await openBilling(page, { status: "active", cancelled: true });
  await expect(page.getByText("Your plan remains available until the current period ends.")).toBeVisible();
});
test("unpaid primary administrators are directed to Billing", async ({ page }) => {
  await openBilling(page, { status: "unpaid", businessCurrent: true, billingOnly: true });
  await expect(page).toHaveURL(/\/super-admin\/billing/, { timeout: 15000 });
});
test("primary admin can review paid Basic during a trial", async ({ page }) => {
  await openBilling(page);
  await expect(page.getByRole("button", { name: "Activate paid monthly plan" })).toBeVisible();
  await expect(page.getByText("Trial ends")).toBeVisible();
  await expect(page.getByText("30-day free trial")).toHaveCount(0);
});

test("lower plans are hidden while Business access is active", async ({ page }) => {
  await openBilling(page, { status: "active", businessCurrent: true });
  await expect(page.getByRole("heading", { name: "Business", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Basic", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Enterprise", exact: true })).toBeVisible();
});

test("expired Business access offers lower plans for a new checkout", async ({ page }) => {
  await openBilling(page, { status: "expired", businessCurrent: true });
  await expect(page.getByRole("heading", { name: "Basic", exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Choose Basic" })).toBeVisible({ timeout: 15000 });
});

test("secondary admin sees read-only billing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBilling(page, { primary: false });
  await expect(page.getByText("Read-only billing access")).toBeVisible();
  await expect(page.getByRole("button", { name: /Activate paid|Cancel auto-renewal/i })).toHaveCount(0);
});

test("expired trial offers a new checkout", async ({ page }) => {
  await openBilling(page, { status: "expired" });
  await expect(page.getByRole("button", { name: "Subscribe to assigned plan" })).toBeVisible();
});

test("Enterprise shows annual pricing without a quote request", async ({ page }) => {
  await openBilling(page, { includeEnterprise: true });
  await page.getByRole("tab", { name: "Yearly" }).click();
  await expect(page.getByText("5% annual discount")).toHaveCount(0);
  await expect(page.getByText("Fixed pricing")).toHaveCount(0);
  await expect(page.getByText(/GST 18%.*(?:134,520|1,34,520)/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Enterprise quote/i })).toHaveCount(0);
});

test("paid upgrades require confirmation before an in-place change", async ({ page }) => {
  const requests = [];
  await openBilling(page, { status: "active", includeEnterprise: true, inPlaceRequests: requests });
  await page.getByRole("button", { name: "Upgrade now" }).click();
  await expect(page.getByText("Estimated adjustment today")).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.getByRole("button", { name: "Confirm upgrade" }).click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toMatchObject({ mode: "now", confirmInPlaceOperationId: "op_1" });
});
