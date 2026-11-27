import { describe, expect, it } from "vitest";
import { UserOptionsQueryDto } from "./dto.mts";

describe("UserOptionsQueryDto", () => {
  it.each([
    "cmwt8096z001h07nyz64g43k1",
    "123e4567-e89b-12d3-a456-426614174000",
  ])("accepts branch identifier %s", (branchId) => {
    expect(UserOptionsQueryDto.parse({ branchId })).toEqual({ branchId });
  });

  it("accepts an omitted branch filter", () => {
    expect(UserOptionsQueryDto.parse({})).toEqual({});
  });

  it("rejects an empty or overlong branch identifier", () => {
    expect(UserOptionsQueryDto.safeParse({ branchId: "" }).success).toBe(false);
    expect(
      UserOptionsQueryDto.safeParse({ branchId: "x".repeat(65) }).success,
    ).toBe(false);
  });
});
