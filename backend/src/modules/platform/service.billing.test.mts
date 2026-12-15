import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const mocks = vi.hoisted(() => ({
  organizationFindUnique: vi.fn(), planFindUnique: vi.fn(), planCreate: vi.fn(), priceCreate: vi.fn(), offerCreate: vi.fn(),
  offerFindUnique: vi.fn(), transaction: vi.fn(), auditLog: vi.fn(),
  planPriceFindUnique: vi.fn(), planPriceUpsert: vi.fn(), planPriceDeleteMany: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    organization: { findUnique: mocks.organizationFindUnique },
    plan: { findUnique: mocks.planFindUnique, create: mocks.planCreate },
    planPrice: {
      findUnique: mocks.planPriceFindUnique,
      upsert: mocks.planPriceUpsert,
      deleteMany: mocks.planPriceDeleteMany,
      create: mocks.priceCreate,
    },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/utils/audit.service.mts", () => ({ default: { log: mocks.auditLog } }));
vi.mock("@/lib/brcypt.mts", () => ({ default: {} }));
vi.mock("@/lib/orgCategorySeed.mts", () => ({ seedOrgCategories: vi.fn() }));
vi.mock("@/lib/orgRoleSeed.mts", () => ({ seedOrgRoles: vi.fn(), seedOrgStructure: vi.fn() }));

import platformService from "./service.mts";
import { CreatePlanDto } from "./dto.mts";

const stableOfferInput = {
  idempotencyKey: "a4c08a64-ff21-4d84-881c-32cfdb07fb5a",
  organizationId: "org_acme", name: "Acme Enterprise", amount: 10000, currency: "INR" as const, billingInterval: "monthly" as const,
  maxAgents: 50, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
};

function offerRequestHash(input: typeof stableOfferInput) {
  return createHash("sha256")
    .update(JSON.stringify(Object.entries(input).filter(([key]) => key !== "idempotencyKey").sort(([left], [right]) => left.localeCompare(right))))
    .digest("hex");
}

describe("platform Enterprise offers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.organizationFindUnique.mockResolvedValue({ id: "org_acme", name: "Acme", billingCountry: "IN" });
    mocks.planFindUnique.mockResolvedValue({ id: "plan_enterprise_template", sortOrder: 10, supportTier: "custom", maxAgents: null, maxOrgAdmins: null, maxTicketsMonth: null, maxContacts: null, storageMb: null, featureTicketing: true, featureAssignAgents: true, featureEmailNotifications: true, featureAuditLogs: true, featureRbac: true, featureReports: true, featureSla: true, featureMfa: true, featureMultiBranch: true, featureLiveChat: true });
    mocks.planCreate.mockResolvedValue({ id: "plan_offer", code: "ENT_123", name: "Acme Enterprise" });
    mocks.priceCreate.mockResolvedValue({});
    mocks.offerFindUnique.mockResolvedValue(null);
    mocks.offerCreate.mockResolvedValue({ id: "offer_123", organizationId: "org_acme", planId: "plan_offer", grossAmount: 11800, plan: { id: "plan_offer", code: "ENT_123" } });
    mocks.auditLog.mockResolvedValue(undefined);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $executeRaw: vi.fn(),
      plan: { create: mocks.planCreate, findUnique: mocks.planFindUnique },
      planPrice: {
        create: mocks.priceCreate,
        findUnique: mocks.planPriceFindUnique,
        upsert: mocks.planPriceUpsert,
        deleteMany: mocks.planPriceDeleteMany,
      },
      organizationPlanOffer: { findUnique: mocks.offerFindUnique, create: mocks.offerCreate },
    }));
  });

  it("creates a private priced offer without assigning it to the organization", async () => {
    const offer = await platformService.createEnterpriseOffer({
      ...stableOfferInput,
    }, { id: "admin_1", name: "Platform Admin" } as any);

    expect(offer.id).toBe("offer_123");
    expect(mocks.planCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isPublic: false, isActive: true, trialDays: 0, maxAgents: 50 }) }));
    expect(mocks.priceCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ planId: "plan_offer", amount: 10000, currency: "INR", billingInterval: "monthly" }) });
    expect(mocks.offerCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ organizationId: "org_acme", planId: "plan_offer", baseAmount: 10000, taxableAmount: 10000, taxAmount: 1800, grossAmount: 11800, taxRateBps: 1800 }), include: expect.any(Object) });
    expect(mocks.auditLog).toHaveBeenCalledOnce();
    expect(mocks.organizationFindUnique).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ billingCountry: true }) }));
  });

  it("returns the existing offer when the same idempotency key is retried", async () => {
    const existingOffer = { id: "offer_existing", requestHash: offerRequestHash(stableOfferInput), plan: { code: "ENT_EXISTING" } };
    mocks.offerFindUnique.mockResolvedValue(existingOffer);
    const offer = await platformService.createEnterpriseOffer({ ...stableOfferInput }, { id: "admin_1", name: "Platform Admin" } as any);

    expect(offer).toBe(existingOffer);
    expect(mocks.planCreate).not.toHaveBeenCalled();
    expect(mocks.offerCreate).not.toHaveBeenCalled();
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it("rejects reusing an idempotency key with changed offer terms", async () => {
    mocks.offerFindUnique.mockResolvedValue({ requestHash: offerRequestHash(stableOfferInput) });

    await expect(platformService.createEnterpriseOffer({ ...stableOfferInput, amount: 12000 }, { id: "admin_1", name: "Platform Admin" } as any))
      .rejects.toThrow("already used for a different Enterprise offer request");
    expect(mocks.planCreate).not.toHaveBeenCalled();
  });

  it("creates a zero-price customize plan with INR monthly and yearly prices", async () => {
    mocks.planFindUnique.mockResolvedValue(null);
    mocks.planCreate.mockResolvedValue({
      id: "plan_custom_1",
      code: "CUSTOMIZE",
      name: "Customize",
      monthlyPriceInr: 0,
    });
    mocks.planPriceFindUnique.mockResolvedValue(null);
    mocks.planPriceUpsert.mockResolvedValue({});
    mocks.planPriceDeleteMany.mockResolvedValue({ count: 0 });

    const created = await platformService.createPlan(CreatePlanDto.parse({
      code: "CUSTOMIZE",
      name: "Customize",
      monthlyPriceInr: 0,
      trialDays: 0,
      priceMappings: [
        { currency: "INR", billingInterval: "monthly", amount: 0, razorpayPlanId: null },
        { currency: "INR", billingInterval: "yearly", amount: 0, razorpayPlanId: null },
        { currency: "USD", billingInterval: "monthly", amount: null, razorpayPlanId: null },
      ],
    }), { id: "admin_1", name: "Platform Admin" } as any);

    expect(created.id).toBe("plan_custom_1");
    expect(mocks.planCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        code: "CUSTOMIZE",
        name: "Customize",
        monthlyPriceInr: 0,
      }),
    }));
    expect(mocks.planPriceUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        planId_billingInterval_currency: {
          planId: "plan_custom_1",
          billingInterval: "monthly",
          currency: "INR",
        },
      },
      create: expect.objectContaining({
        amount: 0,
        razorpayPlanId: null,
      }),
    }));
    expect(mocks.planPriceUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        planId_billingInterval_currency: {
          planId: "plan_custom_1",
          billingInterval: "yearly",
          currency: "INR",
        },
      },
      create: expect.objectContaining({
        amount: 0,
        razorpayPlanId: null,
      }),
    }));
    expect(mocks.planPriceDeleteMany).toHaveBeenCalledWith({
      where: {
        planId: "plan_custom_1",
        billingInterval: "monthly",
        currency: "USD",
      },
    });
    expect(mocks.auditLog).toHaveBeenCalledOnce();
  });
});
