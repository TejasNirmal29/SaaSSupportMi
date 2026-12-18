import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), updateOffers: vi.fn() }));
vi.mock("@/lib/prisma.mts", () => ({ prisma: {
  organizationBillingOperation: { findFirst: mocks.find, update: mocks.update },
  organizationPlanOffer: { updateMany: mocks.updateOffers },
} }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));

import { cancelScheduledOrganizationPlanChange } from "./billing.mts";

describe("cancel an in-place scheduled plan change", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    mocks.find.mockResolvedValue({ id: "op_1", sourceSubscriptionId: "sub_1", startAt: new Date(Date.now() + 86400000), metadata: { inPlaceScheduled: true } });
    mocks.update.mockResolvedValue({});
  });

  it("cancels the scheduled change while retaining the subscription", async () => {
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => ({
      ok: true, status: 200,
      json: async () => ({ id: "sub_1", has_scheduled_changes: !init?.method || init.method === "GET" }),
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(cancelScheduledOrganizationPlanChange("org_1")).resolves.toEqual({ cancelled: true, sourceNeedsAuthorization: false });
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringContaining("/subscriptions/sub_1"), expect.stringContaining("/subscriptions/sub_1/cancel_scheduled_changes"),
    ]);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "op_1" }, data: expect.objectContaining({ status: "cancelled" }) }));
  });

  it("does not mark a change cancelled without provider confirmation", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: "sub_1", has_scheduled_changes: true }) })));
    await expect(cancelScheduledOrganizationPlanChange("org_1")).rejects.toThrow("has not confirmed cancellation");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects cancellation once the change may have taken effect", async () => {
    mocks.find.mockResolvedValue({ id: "op_1", sourceSubscriptionId: "sub_1", startAt: new Date(Date.now() - 1000), metadata: { inPlaceScheduled: true } });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(cancelScheduledOrganizationPlanChange("org_1")).rejects.toThrow("may already be effective");
    expect(fetch).not.toHaveBeenCalled();
  });
});
