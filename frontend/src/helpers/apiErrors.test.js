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

  it("passes through short safe messages", () => {
    expect(toUserMessage({ messages: ["Email already in use"] })).toBe(
      "Email already in use",
    );
  });
});
