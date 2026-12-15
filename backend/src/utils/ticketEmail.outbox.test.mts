import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma.mts", () => ({ prisma: {} }));
vi.mock("./mailer.mts", () => ({ default: {} }));

const { ticketEmailRetryDelayMs } = await import("./ticketEmail.outbox.mts");

describe("ticket email retry timing", () => {
  it("retries OTP messages quickly so their short verification window is useful", () => {
    expect(ticketEmailRetryDelayMs("VENDOR_OTP", 1)).toBe(5_000);
    expect(ticketEmailRetryDelayMs("VENDOR_OTP", 2)).toBe(10_000);
    expect(ticketEmailRetryDelayMs("VENDOR_OTP", 8)).toBe(60_000);
  });

  it("uses bounded exponential retries for other ticket mail", () => {
    expect(ticketEmailRetryDelayMs("VENDOR_ASSIGNED", 1)).toBe(30_000);
    expect(ticketEmailRetryDelayMs("VENDOR_ASSIGNED", 4)).toBe(240_000);
    expect(ticketEmailRetryDelayMs("VENDOR_ASSIGNED", 8)).toBe(300_000);
  });
});
