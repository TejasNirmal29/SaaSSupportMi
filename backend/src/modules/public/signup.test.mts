// import { beforeEach, describe, expect, it, vi } from "vitest";

// const mocks = vi.hoisted(() => ({
//   planFindFirst: vi.fn(), planFindUnique: vi.fn(), userFindFirst: vi.fn(), organizationFindUnique: vi.fn(),
//   quoteCreate: vi.fn(), platformAdminFindMany: vi.fn(), notificationCreateMany: vi.fn(),
//   pendingFindFirst: vi.fn(), pendingFindUnique: vi.fn(), pendingCreate: vi.fn(), pendingUpdate: vi.fn(),
//   organizationCreate: vi.fn(), userCreate: vi.fn(), subscriptionCreate: vi.fn(), raw: vi.fn(), transaction: vi.fn(),
//   hashPassword: vi.fn(), comparePassword: vi.fn(), ensureTaxedPlan: vi.fn(), createSubscription: vi.fn(),
//   fetchSubscription: vi.fn(), cancelSubscription: vi.fn(), paymentLookup: vi.fn(), verifyPlan: vi.fn(),
//   seedCategories: vi.fn(), seedRoles: vi.fn(), seedStructure: vi.fn(),
// }));

// vi.mock("@/lib/prisma.mts", () => ({
//   prisma: {
//     plan: { findFirst: mocks.planFindFirst, findUnique: mocks.planFindUnique },
//     organization: { findUnique: mocks.organizationFindUnique },
//     pendingOrganizationSignup: {
//       findFirst: mocks.pendingFindFirst, findUnique: mocks.pendingFindUnique,
//       create: mocks.pendingCreate, update: mocks.pendingUpdate,
//     },
//     enterpriseQuoteRequest: { create: mocks.quoteCreate },
//     notification: { createMany: mocks.notificationCreateMany },
//     user: { findFirst: mocks.userFindFirst, findMany: mocks.platformAdminFindMany },
//     $transaction: mocks.transaction,
//   },
// }));
// vi.mock("@/lib/brcypt.mts", () => ({ default: { hashPassword: mocks.hashPassword, comparePassword: mocks.comparePassword } }));
// vi.mock("@/lib/orgCategorySeed.mts", () => ({ seedOrgCategories: mocks.seedCategories }));
// vi.mock("@/lib/orgRoleSeed.mts", () => ({ seedOrgRoles: mocks.seedRoles, seedOrgStructure: mocks.seedStructure }));
// vi.mock("@/modules/orgPlan/billing.mts", () => ({
//   createRazorpaySubscriptionForSignup: mocks.createSubscription,
//   cancelPendingRazorpaySubscription: mocks.cancelSubscription,
//   ensureTaxedRazorpayPlanPrice: mocks.ensureTaxedPlan,
//   fetchRazorpaySubscription: mocks.fetchSubscription,
//   getRazorpayPayment: mocks.paymentLookup,
//   getRazorpayKeyId: () => "rzp_test_key",
//   verifyRazorpayPlanPrice: mocks.verifyPlan,
//   verifySubscriptionSignature: () => true,
// }));

// import { startPublicSignup, submitEnterpriseQuote } from "./signup.mts";

// const input = {
//   organizationName: "Acme Support", organizationSlug: "acme-support", adminName: "Ada Admin",
//   adminEmail: "ada@example.com", adminPhone: "9876543210", password: "safe-password-123",
//   planCode: "BASIC", currency: "INR", billingInterval: "monthly", billingCountry: "IN",
// };
// const plan = {
//   id: "plan-local", code: "BASIC", name: "Basic", description: "Basic plan", monthlyPriceInr: 100,
//   trialDays: 30, prices: [{ id: "price-basic", amount: 100, currency: "INR", billingInterval: "monthly" }],
// };
// const tax = { razorpayPlanId: "plan_provider", taxJurisdiction: "IN", taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118 };

// function pendingSignup(overrides: Record<string, unknown> = {}) {
//   const createdAt = new Date(Date.now() - 60_000);
//   return {
//     id: "signup_123", organizationName: input.organizationName, organizationSlug: input.organizationSlug,
//     adminName: input.adminName, adminEmail: input.adminEmail, adminPhone: input.adminPhone,
//     passwordHash: "bcrypt-hash", planId: plan.id, razorpayPlanId: tax.razorpayPlanId,
//     currency: "INR", billingInterval: "monthly", price: 100, billingCountry: "IN", billingState: null, gstin: null,
//     taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118, taxJurisdiction: "IN",
//     status: "pending", expiresAt: new Date(Date.now() - 1_000), trialEndsAt: new Date(createdAt.getTime() + 30 * 86_400_000),
//     createdAt, razorpaySubscriptionId: "sub_existing", organizationId: null, ...overrides,
//   };
// }

// function transactionClient() {
//   return {
//     $executeRaw: mocks.raw,
//     $queryRaw: mocks.raw,
//     user: { findFirst: mocks.userFindFirst, findMany: mocks.platformAdminFindMany, create: mocks.userCreate },
//     organization: { findUnique: mocks.organizationFindUnique, create: mocks.organizationCreate },
//     pendingOrganizationSignup: { findFirst: mocks.pendingFindFirst, findUnique: mocks.pendingFindUnique, create: mocks.pendingCreate, update: mocks.pendingUpdate },
//     enterpriseQuoteRequest: { create: mocks.quoteCreate },
//     notification: { createMany: mocks.notificationCreateMany },
//     organizationSubscription: { create: mocks.subscriptionCreate },
//     branchMembership: { create: vi.fn().mockResolvedValue({}) },
//   };
// }

// describe("public signup billing recovery", () => {
//   beforeEach(() => {
//     vi.clearAllMocks();
//     mocks.planFindFirst.mockResolvedValue(plan);
//     mocks.planFindUnique.mockResolvedValue({ code: "BASIC", name: "Basic" });
//     mocks.userFindFirst.mockResolvedValue(null);
//     mocks.platformAdminFindMany.mockResolvedValue([{ id: "platform_admin" }]);
//     mocks.quoteCreate.mockResolvedValue({ id: "quote_123", organizationName: "Acme Support" });
//     mocks.notificationCreateMany.mockResolvedValue({ count: 1 });
//     mocks.organizationFindUnique.mockResolvedValue(null);
//     mocks.pendingFindFirst.mockResolvedValue(null);
//     mocks.pendingFindUnique.mockResolvedValue(null);
//     mocks.pendingCreate.mockImplementation(async ({ data }) => ({ id: "signup_new", createdAt: new Date(), ...data }));
//     mocks.pendingUpdate.mockResolvedValue({});
//     mocks.organizationCreate.mockResolvedValue({ id: "org_new", name: input.organizationName, slug: input.organizationSlug });
//     mocks.userCreate.mockResolvedValue({});
//     mocks.subscriptionCreate.mockResolvedValue({});
//     mocks.raw.mockResolvedValue([]);
//     mocks.transaction.mockImplementation(async (callback) => callback(transactionClient()));
//     mocks.hashPassword.mockResolvedValue("bcrypt-hash");
//     mocks.comparePassword.mockResolvedValue(true);
//     mocks.ensureTaxedPlan.mockResolvedValue(tax);
//     mocks.createSubscription.mockResolvedValue({ id: "sub_new" });
//     mocks.fetchSubscription.mockResolvedValue(null);
//     mocks.cancelSubscription.mockResolvedValue({ status: "cancelled" });
//     mocks.paymentLookup.mockResolvedValue(null);
//     mocks.verifyPlan.mockResolvedValue({ id: tax.razorpayPlanId });
//     mocks.seedCategories.mockResolvedValue(undefined);
//     mocks.seedRoles.mockResolvedValue({ "org-owner": "role-owner" });
//     mocks.seedStructure.mockResolvedValue({ departmentId: "dept-1", branchId: "branch-1" });
//   });

//   it("persists the pending signup before opening a Razorpay subscription and claims its trial", async () => {
//     const result = await startPublicSignup(input);

//     expect(mocks.pendingCreate).toHaveBeenCalledOnce();
//     expect(mocks.createSubscription).toHaveBeenCalledWith(expect.objectContaining({ planId: tax.razorpayPlanId, trialDays: 30 }));
//     expect(result).toMatchObject({ signupId: "signup_new", subscriptionId: "sub_new", trialDays: 30 });
//   });

//   it("reuses an equivalent open provider checkout after its local expiry", async () => {
//     const pending = pendingSignup();
//     const provider = { id: "sub_existing", plan_id: tax.razorpayPlanId, status: "created", expire_by: Math.floor(Date.now() / 1000) + 3600, notes: { supportmi_signup_id: pending.id } };
//     mocks.pendingFindFirst.mockResolvedValue(pending);
//     mocks.fetchSubscription.mockResolvedValue(provider);

//     const result = await startPublicSignup(input);

//     expect(mocks.createSubscription).not.toHaveBeenCalled();
//     expect(result).toMatchObject({ signupId: pending.id, subscriptionId: pending.razorpaySubscriptionId, trialDays: 30 });
//   });

//   it("finishes a provider-authorized signup even after the local checkout timestamp", async () => {
//     const pending = pendingSignup();
//     const provider = { id: pending.razorpaySubscriptionId, plan_id: pending.razorpayPlanId, status: "active", quantity: 1, payment_id: "pay_auth", notes: { supportmi_signup_id: pending.id } };
//     mocks.pendingFindFirst.mockResolvedValue(pending);
//     mocks.pendingFindUnique.mockResolvedValue(pending);
//     mocks.fetchSubscription.mockResolvedValue(provider);
//     mocks.paymentLookup.mockResolvedValue({ id: "pay_auth", subscription_id: pending.razorpaySubscriptionId, currency: "INR", status: "refunded" });

//     const result = await startPublicSignup(input);

//     expect(result).toMatchObject({ completed: true, organization: { name: input.organizationName, slug: input.organizationSlug }, adminEmail: input.adminEmail });
//     expect(mocks.verifyPlan).toHaveBeenCalledWith(tax.razorpayPlanId, 118, "INR", "monthly");
//     expect(mocks.organizationCreate).toHaveBeenCalledOnce();
//     expect(mocks.createSubscription).not.toHaveBeenCalled();
//   });

//   it("notifies active platform admins when an Enterprise quote is persisted", async () => {
//     const result = await submitEnterpriseQuote({
//       organizationName: "Acme Support", contactName: "Ada Admin", contactEmail: " ADA@EXAMPLE.COM ", phone: "9876543210",
//       requestedUsers: 50, requestedAdmins: 5, expectedTicketsPerMonth: 1000, requestedStorageGb: 100,
//       billingInterval: "monthly", currency: "inr", requirements: " Dedicated onboarding ",
//     });

//     expect(result).toEqual({ requestId: "quote_123", organizationName: "Acme Support" });
//     expect(mocks.quoteCreate).toHaveBeenCalledWith(expect.objectContaining({
//       data: expect.objectContaining({ contactEmail: "ada@example.com", currency: "INR", requirements: "Dedicated onboarding" }),
//     }));
//     expect(mocks.notificationCreateMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
//       recipientId: "platform_admin", entityType: "EnterpriseQuoteRequest", entityId: "quote_123",
//     })] });
//   });
// });


import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  planFindFirst: vi.fn(), planFindUnique: vi.fn(), userFindFirst: vi.fn(), organizationFindUnique: vi.fn(),
  quoteCreate: vi.fn(), platformAdminFindMany: vi.fn(), notificationCreateMany: vi.fn(),
  pendingFindFirst: vi.fn(), pendingFindUnique: vi.fn(), pendingCreate: vi.fn(), pendingUpdate: vi.fn(),
  organizationCreate: vi.fn(), userCreate: vi.fn(), subscriptionCreate: vi.fn(), raw: vi.fn(), transaction: vi.fn(),
  hashPassword: vi.fn(), comparePassword: vi.fn(), ensureTaxedPlan: vi.fn(), createSubscription: vi.fn(),
  fetchSubscription: vi.fn(), cancelSubscription: vi.fn(), paymentLookup: vi.fn(), verifyPlan: vi.fn(),
  seedCategories: vi.fn(), seedRoles: vi.fn(), seedStructure: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    plan: { findFirst: mocks.planFindFirst, findUnique: mocks.planFindUnique },
    organization: { findUnique: mocks.organizationFindUnique },
    pendingOrganizationSignup: {
      findFirst: mocks.pendingFindFirst, findUnique: mocks.pendingFindUnique,
      create: mocks.pendingCreate, update: mocks.pendingUpdate,
    },
    enterpriseQuoteRequest: { create: mocks.quoteCreate },
    notification: { createMany: mocks.notificationCreateMany },
    user: { findFirst: mocks.userFindFirst, findMany: mocks.platformAdminFindMany },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/brcypt.mts", () => ({ default: { hashPassword: mocks.hashPassword, comparePassword: mocks.comparePassword } }));
vi.mock("@/lib/orgCategorySeed.mts", () => ({ seedOrgCategories: mocks.seedCategories }));
vi.mock("@/lib/orgRoleSeed.mts", () => ({ seedOrgRoles: mocks.seedRoles, seedOrgStructure: mocks.seedStructure }));
vi.mock("@/modules/orgPlan/billing.mts", () => ({
  createRazorpaySubscriptionForSignup: mocks.createSubscription,
  cancelPendingRazorpaySubscription: mocks.cancelSubscription,
  ensureTaxedRazorpayPlanPrice: mocks.ensureTaxedPlan,
  fetchRazorpaySubscription: mocks.fetchSubscription,
  getRazorpayPayment: mocks.paymentLookup,
  matchesCapturedPayment: (payment: any, amount: number, currency: string) =>
    payment?.status === "captured" && !payment.amount_refunded && payment.amount === amount * 100 && payment.currency === currency,
  getRazorpayKeyId: () => "rzp_test_key",
  verifyRazorpayPlanPrice: mocks.verifyPlan,
  verifySubscriptionSignature: () => true,
}));

import { startPublicSignup, submitEnterpriseQuote, verifyPublicSignup } from "./signup.mts";

const input = {
  organizationName: "Acme Support", organizationSlug: "acme-support", adminName: "Ada Admin",
  adminEmail: "ada@example.com", adminPhone: "9876543210", password: "safe-password-123",
  planCode: "BASIC", currency: "INR", billingInterval: "monthly", billingCountry: "IN",
};
const plan = {
  id: "plan-local", code: "BASIC", name: "Basic", description: "Basic plan", monthlyPriceInr: 100,
  trialDays: 30, prices: [{ id: "price-basic", amount: 100, currency: "INR", billingInterval: "monthly" }],
};
const tax = { razorpayPlanId: "plan_provider", taxJurisdiction: "IN", taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118 };

function pendingSignup(overrides: Record<string, unknown> = {}) {
  const createdAt = new Date(Date.now() - 60_000);
  return {
    id: "signup_123", organizationName: input.organizationName, organizationSlug: input.organizationSlug,
    adminName: input.adminName, adminEmail: input.adminEmail, adminPhone: input.adminPhone,
    passwordHash: "bcrypt-hash", planId: plan.id, razorpayPlanId: tax.razorpayPlanId,
    currency: "INR", billingInterval: "monthly", price: 100, billingCountry: "IN", billingState: null, gstin: null,
    taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118, taxJurisdiction: "IN",
    status: "pending", expiresAt: new Date(Date.now() + 30 * 60_000),
    trialEndsAt: new Date(createdAt.getTime() + 30 * 86_400_000), createdAt, razorpaySubscriptionId: null, organizationId: null, ...overrides,
  };
}

function transactionClient() {
  return {
    $executeRaw: mocks.raw,
    $queryRaw: mocks.raw,
    user: { findFirst: mocks.userFindFirst, findMany: mocks.platformAdminFindMany, create: mocks.userCreate },
    organization: { findUnique: mocks.organizationFindUnique, create: mocks.organizationCreate },
    pendingOrganizationSignup: {
      findFirst: mocks.pendingFindFirst, findUnique: mocks.pendingFindUnique,
      create: mocks.pendingCreate, update: mocks.pendingUpdate,
    },
    enterpriseQuoteRequest: { create: mocks.quoteCreate },
    notification: { createMany: mocks.notificationCreateMany },
    organizationSubscription: { create: mocks.subscriptionCreate },
    branchMembership: { create: vi.fn().mockResolvedValue({}) },
  };
}

describe("public signup (plan-less, no Razorpay)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.planFindFirst.mockResolvedValue(plan);
    mocks.planFindUnique.mockResolvedValue({ code: "BASIC", name: "Basic" });
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.platformAdminFindMany.mockResolvedValue([{ id: "platform_admin" }]);
    mocks.quoteCreate.mockResolvedValue({ id: "quote_123", organizationName: "Acme Support" });
    mocks.notificationCreateMany.mockResolvedValue({ count: 1 });
    mocks.organizationFindUnique.mockResolvedValue(null);
    mocks.pendingFindFirst.mockResolvedValue(null);
    mocks.pendingFindUnique.mockResolvedValue(null);
    mocks.pendingCreate.mockImplementation(async ({ data }) => ({ id: "signup_new", createdAt: new Date(), ...data }));
    mocks.pendingUpdate.mockResolvedValue({});
    mocks.organizationCreate.mockResolvedValue({ id: "org_new", name: input.organizationName, slug: input.organizationSlug });
    mocks.userCreate.mockResolvedValue({ id: "user_admin" });
    mocks.subscriptionCreate.mockResolvedValue({});
    mocks.raw.mockResolvedValue([]);
    mocks.transaction.mockImplementation(async (callback) => callback(transactionClient()));
    mocks.hashPassword.mockResolvedValue("bcrypt-hash");
    mocks.comparePassword.mockResolvedValue(true);
    mocks.ensureTaxedPlan.mockResolvedValue(tax);
    mocks.createSubscription.mockResolvedValue({ id: "sub_new" });
    mocks.fetchSubscription.mockResolvedValue(null);
    mocks.cancelSubscription.mockResolvedValue({ status: "cancelled" });
    mocks.paymentLookup.mockResolvedValue(null);
    mocks.verifyPlan.mockResolvedValue({ id: tax.razorpayPlanId });
    mocks.seedCategories.mockResolvedValue(undefined);
    mocks.seedRoles.mockResolvedValue({ "org-owner": "role-owner" });
    mocks.seedStructure.mockResolvedValue({ departmentId: "dept-1", branchId: "branch-1" });
  });

  it("creates the pending signup, claims the trial, and finalizes the workspace without calling Razorpay", async () => {
    // finalizeSignup() re-loads the pending row by id; hand back the created row.
    mocks.pendingFindUnique.mockResolvedValue(pendingSignup({ id: "signup_new", status: "pending" }));

    const result = await startPublicSignup(input);

    expect(mocks.pendingCreate).toHaveBeenCalledOnce();
    const createArgs = mocks.pendingCreate.mock.calls[0][0];
    expect(createArgs.data).toEqual(expect.objectContaining({
      organizationName: input.organizationName,
      organizationSlug: input.organizationSlug,
      adminEmail: input.adminEmail,
      billingInterval: "monthly",
      currency: "INR",
    }));
    expect(createArgs.data.trialEndsAt).toBeInstanceOf(Date);

    expect(mocks.createSubscription).not.toHaveBeenCalled();
    expect(mocks.ensureTaxedPlan).not.toHaveBeenCalled();
    expect(mocks.subscriptionCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      razorpaySubscriptionId: "trial_org_new", status: "trialing", paymentMethod: "complimentary_trial",
      trialEndsAt: expect.any(Date),
    }) });
    expect(mocks.organizationCreate).toHaveBeenCalledOnce();
    expect(mocks.userCreate).toHaveBeenCalledOnce();
    expect(mocks.pendingUpdate).toHaveBeenCalledWith({
      where: { id: "signup_new" },
      data: { status: "completed", organizationId: "org_new", passwordHash: null },
    });
    expect(result).toMatchObject({
      completed: true,
      organization: { name: input.organizationName, slug: input.organizationSlug },
      adminEmail: input.adminEmail,
    });
  });

  it("defaults to Basic when the signup form omits the plan code", async () => {
    const { planCode: _planCode, ...form } = input;
    mocks.pendingFindUnique.mockResolvedValue(pendingSignup({ id: "signup_new" }));
    await expect(startPublicSignup(form)).resolves.toMatchObject({ completed: true });
  });

  it("resumes a matching open pending signup and finalizes it without calling Razorpay", async () => {
    const pending = pendingSignup({ status: "pending" });
    mocks.pendingFindFirst.mockResolvedValue(pending);
    mocks.pendingFindUnique.mockResolvedValue(pending);

    const result = await startPublicSignup(input);

    expect(mocks.pendingCreate).not.toHaveBeenCalled();
    expect(mocks.createSubscription).not.toHaveBeenCalled();
    expect(mocks.organizationCreate).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      completed: true,
      organization: { name: input.organizationName, slug: input.organizationSlug },
      adminEmail: input.adminEmail,
    });
  });

  it("rejects an open signup with a cleared password hash", async () => {
    const pending = pendingSignup({ id: "signup_resume", status: "pending", passwordHash: null });
    mocks.pendingFindFirst.mockResolvedValue(pending);
    mocks.pendingFindUnique.mockResolvedValue({ ...pending, passwordHash: "bcrypt-hash" });

    await expect(startPublicSignup(input)).rejects.toThrow(/cannot be resumed/);
    expect(mocks.pendingUpdate).not.toHaveBeenCalled();
    expect(mocks.organizationCreate).not.toHaveBeenCalled();
  });

  it("requires the original password to resume a pending signup", async () => {
    mocks.pendingFindFirst.mockResolvedValue(pendingSignup());
    mocks.comparePassword.mockResolvedValue(false);
    await expect(startPublicSignup(input)).rejects.toThrow(/cannot be resumed/);
    expect(mocks.organizationCreate).not.toHaveBeenCalled();
  });

  it("finishes a legacy paid signup only after verifying the full captured payment", async () => {
    const pending = pendingSignup({ trialEndsAt: null, razorpaySubscriptionId: "sub_old" });
    mocks.pendingFindUnique.mockResolvedValue(pending);
    mocks.fetchSubscription.mockResolvedValue({
      id: "sub_old", plan_id: "plan_provider", quantity: 1, status: "active",
      notes: { supportmi_signup_id: pending.id }, current_start: 1800000000, current_end: 1900000000,
    });
    mocks.paymentLookup.mockResolvedValue({
      id: "pay_old", subscription_id: "sub_old", status: "captured", currency: "INR", amount: 11800,
    });
    await verifyPublicSignup({ signupId: pending.id, razorpayPaymentId: "pay_old", razorpaySubscriptionId: "sub_old", razorpaySignature: "sig" });
    expect(mocks.subscriptionCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      razorpaySubscriptionId: "sub_old", status: "active", lastPaymentId: "pay_old",
    }) });
  });

  it("rejects a legacy paid signup with an authorization-only payment", async () => {
    const pending = pendingSignup({ trialEndsAt: null, razorpaySubscriptionId: "sub_old" });
    mocks.pendingFindUnique.mockResolvedValue(pending);
    mocks.fetchSubscription.mockResolvedValue({
      id: "sub_old", plan_id: "plan_provider", quantity: 1, status: "active", notes: { supportmi_signup_id: pending.id },
    });
    mocks.paymentLookup.mockResolvedValue({ id: "pay_old", subscription_id: "sub_old", status: "authorized", currency: "INR", amount: 500 });
    await expect(verifyPublicSignup({ signupId: pending.id, razorpayPaymentId: "pay_old", razorpaySubscriptionId: "sub_old", razorpaySignature: "sig" }))
      .rejects.toThrow(/payment has not been verified/);
    expect(mocks.organizationCreate).not.toHaveBeenCalled();
  });

  it("rejects a signup when an open pending record belongs to a different identity", async () => {
    const pending = pendingSignup({ organizationSlug: "someone-else" });
    mocks.pendingFindFirst.mockResolvedValue(pending);

    await expect(startPublicSignup(input)).rejects.toThrow(/Contact SupportMi/i);
    expect(mocks.pendingCreate).not.toHaveBeenCalled();
    expect(mocks.createSubscription).not.toHaveBeenCalled();
    expect(mocks.organizationCreate).not.toHaveBeenCalled();
  });

  it("notifies active platform admins when an Enterprise quote is persisted", async () => {
    const result = await submitEnterpriseQuote({
      organizationName: "Acme Support", contactName: "Ada Admin", contactEmail: " ADA@EXAMPLE.COM ", phone: "9876543210",
      requestedUsers: 50, requestedAdmins: 5, expectedTicketsPerMonth: 1000, requestedStorageGb: 100,
      billingInterval: "monthly", currency: "inr", requirements: " Dedicated onboarding ",
    });

    expect(result).toEqual({ requestId: "quote_123", organizationName: "Acme Support" });
    expect(mocks.quoteCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ contactEmail: "ada@example.com", currency: "INR", requirements: "Dedicated onboarding" }),
    }));
    expect(mocks.notificationCreateMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      recipientId: "platform_admin", entityType: "EnterpriseQuoteRequest", entityId: "quote_123",
    })] });
  });
});
