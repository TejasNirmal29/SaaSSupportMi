import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { buildTicketListFilters, formatUploadLimit } from "./helpdeskUtils.js";

const buildFilters = (channelFilter) =>
  buildTicketListFilters({
    channelFilter,
    dateRange: [],
    dayjs,
  });

describe("buildTicketListFilters", () => {
  it("maps Vendor to fulfillment without sending an invalid channel", () => {
    expect(buildFilters("VENDOR")).toMatchObject({
      channel: undefined,
      fulfillmentType: "EXTERNAL_VENDOR",
    });
  });

  it.each(["EXTERNAL", "INTERNAL"])(
    "preserves the supported %s channel filter",
    (channel) => {
      expect(buildFilters(channel)).toMatchObject({
        channel,
        fulfillmentType: undefined,
      });
    },
  );
});

describe("formatUploadLimit", () => {
  it("keeps a strict below-5-MB limit visibly below 5 MB", () => {
    expect(formatUploadLimit(4_999_999)).toBe("4.999999 MB");
  });

  it("formats whole megabyte limits without unnecessary decimals", () => {
    expect(formatUploadLimit(10_000_000)).toBe("10 MB");
  });
});
