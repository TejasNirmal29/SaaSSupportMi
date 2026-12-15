import { describe, expect, it } from "vitest";
import {
  DEFAULT_CUSTOMER_ATTACHMENT_MAX_BYTES,
  DEFAULT_TICKET_ATTACHMENT_TYPES,
  DEFAULT_VENDOR_ATTACHMENT_MAX_BYTES,
  parseTicketRules,
} from "@/lib/ticket-settings.mts";

describe("parseTicketRules", () => {
  it("keeps existing organizations compatible and enables customer tickets by default", () => {
    expect(parseTicketRules({})).toEqual({
      customerEnabled: true,
      customerAllowedTypes: DEFAULT_TICKET_ATTACHMENT_TYPES,
      customerMaxFileBytes: DEFAULT_CUSTOMER_ATTACHMENT_MAX_BYTES,
      vendorAllowedTypes: DEFAULT_TICKET_ATTACHMENT_TYPES,
      vendorMaxFileBytes: DEFAULT_VENDOR_ATTACHMENT_MAX_BYTES,
    });
  });

  it("normalizes configured file types and caps limits at the supported maximum", () => {
    expect(parseTicketRules({
      tickets: {
        ticketRules: {
          customerEnabled: false,
          customerAllowedTypes: ["PDF", "pdf", "exe"],
          customerMaxFileBytes: 50_000_000,
          vendorAllowedTypes: ["png"],
          vendorMaxFileBytes: 10_000_000,
        },
      },
    })).toEqual({
      customerEnabled: false,
      customerAllowedTypes: ["pdf"],
      customerMaxFileBytes: DEFAULT_CUSTOMER_ATTACHMENT_MAX_BYTES,
      vendorAllowedTypes: ["png"],
      vendorMaxFileBytes: DEFAULT_VENDOR_ATTACHMENT_MAX_BYTES,
    });
  });

  it("falls back safely when configured values are malformed or empty", () => {
    expect(parseTicketRules({
      tickets: {
        ticketRules: {
          customerAllowedTypes: [],
          customerMaxFileBytes: -1,
          vendorAllowedTypes: "pdf",
          vendorMaxFileBytes: Number.NaN,
        },
      },
    })).toMatchObject({
      customerAllowedTypes: DEFAULT_TICKET_ATTACHMENT_TYPES,
      customerMaxFileBytes: DEFAULT_CUSTOMER_ATTACHMENT_MAX_BYTES,
      vendorAllowedTypes: DEFAULT_TICKET_ATTACHMENT_TYPES,
      vendorMaxFileBytes: DEFAULT_VENDOR_ATTACHMENT_MAX_BYTES,
    });
  });
});
