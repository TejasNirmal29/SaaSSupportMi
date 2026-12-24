import { describe, expect, it } from "vitest";
import { SoftDeleteCustomerDto, UpdateCustomerDto } from "./dto.mts";

describe("customer DTOs", () => {
  it("accepts a customer soft-delete request with no optional reason body", () => {
    expect(SoftDeleteCustomerDto.parse(undefined)).toEqual({});
    expect(SoftDeleteCustomerDto.parse({})).toEqual({});
  });

  it("trims and accepts an optional soft-delete reason", () => {
    expect(SoftDeleteCustomerDto.parse({ reason: "  QA cleanup  " })).toEqual({
      reason: "QA cleanup",
    });
  });

  it("keeps customer active status updates as booleans", () => {
    expect(UpdateCustomerDto.parse({ isActive: false })).toEqual({ isActive: false });
    expect(UpdateCustomerDto.parse({ isActive: true })).toEqual({ isActive: true });
  });
});
