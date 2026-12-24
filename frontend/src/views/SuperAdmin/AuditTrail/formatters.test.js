import { describe, expect, it } from "vitest";
import { formatAction } from "./formatters";

describe("audit action labels", () => {
  it("uses vendor labels for legacy vendor audit rows", () => {
    expect(formatAction("USER_CREATED", "Vendor")).toBe("Vendor Created");
    expect(formatAction("USER_UPDATED", "Vendor")).toBe("Vendor Updated");
  });

  it("uses specific labels for new vendor audit actions", () => {
    expect(formatAction("VENDOR_CREATED", "Vendor")).toBe("Vendor Created");
    expect(formatAction("VENDOR_UPDATED", "Vendor")).toBe("Vendor Updated");
    expect(formatAction("VENDOR_DEACTIVATED", "Vendor")).toBe("Vendor Deactivated");
    expect(formatAction("VENDOR_IMPORTED", "Vendor")).toBe("Vendors Imported");
  });

  it("leaves user actions unchanged", () => {
    expect(formatAction("USER_CREATED", "User")).toBe("User Created");
  });
});
