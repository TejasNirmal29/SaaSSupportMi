import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { buildTicketListFilters } from "./helpdeskUtils.js";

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
