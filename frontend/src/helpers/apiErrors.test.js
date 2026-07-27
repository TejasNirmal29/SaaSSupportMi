import { describe, expect, it } from "vitest";
import { toUserMessage } from "./apiErrors";

describe("toUserMessage", () => {
  it("maps forbidden / insufficient role", () => {
    expect(
      toUserMessage({ messages: ["Forbidden: Insufficient role"] }),
    ).toBe("You don't have permission to do that.");
  });

  it("maps 401 status", () => {
    expect(toUserMessage({ status: 401, messages: ["Unauthorized"] })).toBe(
      "Your session has expired. Please sign in again.",
    );
  });

  it("maps network errors", () => {
    expect(toUserMessage({ messages: ["Network Error"] })).toMatch(/reach the server/i);
  });

  it("passes through short safe messages", () => {
    expect(toUserMessage({ messages: ["Email already in use"] })).toBe(
      "Email already in use",
    );
  });
});
