import { describe, expect, it } from "vitest";
import { VendorReportQueryDto } from "./dto.mts";

describe("Vendor report filters", () => {
  it("accepts valid presets and pagination", () => {
    expect(VendorReportQueryDto.parse({ preset: "this_month", page: "2", limit: "20" }))
      .toMatchObject({ page: 2, limit: 20, preset: "this_month" });
  });
  it("rejects malformed, reversed and conflicting dates", () => {
    for (const query of [
      { from: "2026-11-01T00:00:00Z" },
      { from: "2026-11-02T00:00:00Z", to: "2026-11-01T00:00:00Z" },
      { preset: "today", from: "2026-11-01T00:00:00Z", to: "2026-11-02T00:00:00Z" },
      { from: "bad", to: "bad" },
    ]) expect(VendorReportQueryDto.safeParse(query).success).toBe(false);
  });
  it("rejects invalid pagination and IDs", () => {
    for (const query of [{ page: "1bad" }, { limit: "101" }, { page: "0" }, { vendorId: "bad" }]) {
      expect(VendorReportQueryDto.safeParse(query).success).toBe(false);
    }
  });
});
