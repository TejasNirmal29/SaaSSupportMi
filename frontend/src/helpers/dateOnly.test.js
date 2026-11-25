import { describe, expect, it } from "vitest";
import { toDateOnlyString, toDatePickerValue } from "./dateOnly";

describe("date-only employee fields", () => {
  it("keeps an API date stable when parsed for display", () => {
    expect(toDatePickerValue("2024-04-15T00:00:00.000Z").format("YYYY-MM-DD")).toBe("2024-04-15");
  });

  it("sends a calendar date without a timezone", () => {
    expect(toDateOnlyString(toDatePickerValue("2024-04-15T00:00:00.000Z"))).toBe("2024-04-15");
  });
});
