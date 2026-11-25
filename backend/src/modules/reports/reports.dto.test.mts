import { describe, expect, it } from "vitest";
import { OverviewQueryDto, CustomerReportQueryDto } from "./dto.mts";

describe("Reports query filters", () => {
  it("rejects invalid or combined Overview single-date filters", () => {
    expect(OverviewQueryDto.safeParse({ date: "not-a-date" }).success).toBe(false);
    expect(
      OverviewQueryDto.safeParse({ date: "2026-11-24", preset: "today" }).success,
    ).toBe(false);
    expect(
      OverviewQueryDto.safeParse({
        date: "2026-11-24",
        from: "2026-11-01T00:00:00.000Z",
        to: "2026-11-30T23:59:59.999Z",
      }).success,
    ).toBe(false);
  });

  it("does not advertise an ignored Overview city filter", () => {
    const parsed = OverviewQueryDto.parse({ preset: "this_month", city: "Pune" });
    expect(parsed).not.toHaveProperty("city");
  });

  it("keeps city search available on customer reports and exports", () => {
    expect(
      CustomerReportQueryDto.parse({ city: "Pune", page: "1", limit: "20" }).city,
    ).toBe("Pune");
  });
});
