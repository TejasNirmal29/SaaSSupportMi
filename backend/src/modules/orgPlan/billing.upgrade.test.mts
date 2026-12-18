import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock("@/lib/prisma.mts", () => ({ prisma: {
  organizationBillingOperation: { findFirst: mocks.find },
} }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));

import { verifyImmediatePlanUpgrade } from "./billing.mts";

describe("upgrade checkout verification", () => {
  beforeEach(() => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    mocks.find.mockResolvedValue({ id: "op_1", organizationId: "org_1", metadata: { singlePaymentUpgrade: true },
      razorpayOrderId: "order_1", razorpaySubscriptionId: "sub_1" });
  });

  it("rejects a forged mandate callback before contacting Razorpay", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(verifyImmediatePlanUpgrade({ organizationId: "org_1", operationId: "op_1",
      subscriptionId: "sub_1", subscriptionPaymentId: "pay_1", subscriptionSignature: "0".repeat(64) })).rejects.toThrow("could not verify");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a valid signature for a different mandate", async () => {
    const signature = createHmac("sha256", "test-secret").update("pay_1|sub_other").digest("hex");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(verifyImmediatePlanUpgrade({ organizationId: "org_1", operationId: "op_1",
      subscriptionId: "sub_other", subscriptionPaymentId: "pay_1", subscriptionSignature: signature })).rejects.toThrow("could not verify");
    expect(fetch).not.toHaveBeenCalled();
  });
});
