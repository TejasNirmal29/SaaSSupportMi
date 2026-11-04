import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ subscriptionFindFirst: vi.fn(), subscriptionUpdate: vi.fn() }));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: { organizationSubscription: { findFirst: mocks.subscriptionFindFirst, update: mocks.subscriptionUpdate } },
}));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));

import { cancelOrganizationSubscription } from "./billing.mts";

function providerResponse(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload } as Response;
}

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: "org_sub_1", organizationId: "org_1", razorpaySubscriptionId: "sub_1", status: "trialing",
    trialEndsAt: new Date(Date.now() + 10 * 86_400_000), currentEnd: null, currentStart: null,
    ...overrides,
  };
}

describe("cancel organization subscription", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    mocks.subscriptionUpdate.mockImplementation(async ({ data }) => data);
  });

  it("cancels the mandate immediately while retaining trial access", async () => {
    const local = subscription();
    mocks.subscriptionFindFirst.mockResolvedValue(local);
    const fetchMock = vi.fn(async (_input: unknown, _init?: RequestInit) => providerResponse({ id: "sub_1", status: "cancelled", cancel_at_cycle_end: false }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await cancelOrganizationSubscription("org_1");

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ cancel_at_cycle_end: false });
    expect(mocks.subscriptionUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "org_sub_1" },
      data: expect.objectContaining({ status: "cancelled", cancelAtCycleEnd: false }),
    }));
    expect(result).toMatchObject({ status: "cancelled", cancelledDuringTrial: true, trialAccessUntil: local.trialEndsAt });
  });

  it("schedules regular subscriptions to stop at the current cycle end", async () => {
    const local = subscription({ status: "active", trialEndsAt: null, currentEnd: new Date(Date.now() + 10 * 86_400_000) });
    mocks.subscriptionFindFirst.mockResolvedValue(local);
    const fetchMock = vi.fn(async (_input: unknown, _init?: RequestInit) => providerResponse({ id: "sub_1", status: "active", cancel_at_cycle_end: true }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await cancelOrganizationSubscription("org_1");

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ cancel_at_cycle_end: true });
    expect(result).toMatchObject({ status: "active", cancelAtCycleEnd: true, cancelledDuringTrial: false });
  });
});
