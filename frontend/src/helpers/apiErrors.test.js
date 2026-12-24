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

  it("maps invalid credentials without status via pattern", () => {
    expect(toUserMessage({ messages: ["Invalid credentials"] })).toBe(
      "Login failed. Please check your email and password.",
    );
  });

  it("maps invalid credentials with 401 status", () => {
    expect(
      toUserMessage({ status: 401, messages: ["Invalid credentials"] }),
    ).toBe("Login failed. Please check your email and password.");
  });

  it("maps deactivated account on 403", () => {
    expect(
      toUserMessage({ status: 403, messages: ["Account is deactivated"] }),
    ).toMatch(/deactivated/i);
  });

  it("maps network errors", () => {
    expect(toUserMessage({ messages: ["Network Error"] })).toMatch(/reach the server/i);
  });

  it("includes the server retry period for rate limits", () => {
    expect(toUserMessage({ status: 429, data: { message: "Too many requests", retryAfter: 37 } }))
      .toBe("Too many requests. Please try again in about 37 seconds.");
  });

  it("preserves retryAfter from an Axios response nested in the API wrapper", () => {
    expect(toUserMessage({
      status: 429,
      data: { response: { data: { message: "Too many requests", retryAfter: 37 } } },
    })).toBe("Too many requests. Please try again in about 37 seconds.");
  });

  it("uses retryAfter preserved by the shared HTTP error normalizer", () => {
    expect(toUserMessage({
      status: 429,
      messages: ["Too many requests. Please try again after the rate limit window resets."],
      data: { status: 429, retryAfter: 37 },
    })).toBe("Too many requests. Please try again in about 37 seconds.");
  });

  it("passes through short safe messages", () => {
    expect(toUserMessage({ messages: ["Email already in use"] })).toBe(
      "Email already in use",
    );
  });
});
