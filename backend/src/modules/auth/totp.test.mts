import { describe, it, expect } from "vitest";
import { matchingStep } from "./totp.mts";
describe("TOTP verification", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("matches the RFC 6238 SHA-1 test vector", () => {
    expect(matchingStep(secret, "287082", 59000)).toBe(1);
  });
  it("rejects invalid input and codes", () => {
    expect(matchingStep(secret, "123", 59000)).toBeNull();
    expect(matchingStep(secret, "000000", 59000)).toBeNull();
  });
});
