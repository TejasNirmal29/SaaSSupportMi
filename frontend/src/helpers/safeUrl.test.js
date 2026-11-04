import { describe, expect, it } from "vitest";
import { safeExternalUrl } from "./safeUrl.js";

describe("safeExternalUrl", () => {
  it("allows http and https", () => {
    expect(safeExternalUrl("https://maps.google.com/?q=1")).toMatch(
      /^https:\/\//,
    );
    expect(safeExternalUrl("http://example.com")).toMatch(/^http:\/\//);
  });

  it("blocks javascript and data schemes", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
  });

  it("returns null for empty or invalid", () => {
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
  });
});
