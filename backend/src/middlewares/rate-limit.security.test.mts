import { describe, it, expect, beforeAll } from "vitest";
import jwt from "jsonwebtoken";
import type { Request } from "express";
import { resolveClientIdentityKey } from "./rate-limit.middleware.mts";

describe("Rate Limiting Identity Key Resolution Security Tests", () => {
  const secret = "test-jwt-secret-for-rate-limiting-12345";

  beforeAll(() => {
    process.env.JWT_SECRET = secret;
  });

  it("1. Generates user identity key for valid verified JWT", () => {
    const token = jwt.sign(
      { id: "user_123", organizationId: "org_abc", role: "ORG_ADMIN" },
      secret,
      { algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api", expiresIn: "1h" }
    );
    const req = {
      headers: { authorization: `Bearer ${token}` },
      ip: "203.0.113.50",
      socket: { remoteAddress: "203.0.113.50" },
    } as unknown as Request;

    const key = resolveClientIdentityKey(req);
    expect(key).toBe("user:org_abc:user_123");
  });

  it("2. Falls back to client IP on forged or bad signature token", () => {
    const forgedToken = jwt.sign(
      { id: "attacker_id", organizationId: "victim_org" },
      "wrong-secret-signature",
      { algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api" }
    );
    const req = {
      headers: { authorization: `Bearer ${forgedToken}` },
      ip: "203.0.113.50",
      socket: { remoteAddress: "203.0.113.50" },
    } as unknown as Request;

    const key = resolveClientIdentityKey(req);
    expect(key).toBe("203.0.113.50");
  });

  it("3. Falls back to client IP on expired token", () => {
    const expiredToken = jwt.sign(
      { id: "user_old", organizationId: "org_abc" },
      secret,
      { algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api", expiresIn: "-10s" }
    );
    const req = {
      headers: { authorization: `Bearer ${expiredToken}` },
      ip: "203.0.113.50",
      socket: { remoteAddress: "203.0.113.50" },
    } as unknown as Request;

    const key = resolveClientIdentityKey(req);
    expect(key).toBe("203.0.113.50");
  });

  it("4. Falls back to client IP on malformed token string", () => {
    const req = {
      headers: { authorization: "Bearer invalid.malformed.header.parts" },
      ip: "203.0.113.50",
      socket: { remoteAddress: "203.0.113.50" },
    } as unknown as Request;

    const key = resolveClientIdentityKey(req);
    expect(key).toBe("203.0.113.50");
  });

  it("5. Falls back to client IP when no authorization header is present", () => {
    const req = {
      headers: {},
      ip: "203.0.113.50",
      socket: { remoteAddress: "203.0.113.50" },
    } as unknown as Request;

    const key = resolveClientIdentityKey(req);
    expect(key).toBe("203.0.113.50");
  });

  it("6. Multiple users sharing identical IP receive independent keys", () => {
    const user1Token = jwt.sign(
      { id: "alice_1", organizationId: "org_corp" },
      secret,
      { algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api" }
    );
    const user2Token = jwt.sign(
      { id: "bob_2", organizationId: "org_corp" },
      secret,
      { algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api" }
    );

    const sharedOfficeIp = "198.51.100.25";

    const reqAlice = {
      headers: { authorization: `Bearer ${user1Token}` },
      ip: sharedOfficeIp,
      socket: { remoteAddress: sharedOfficeIp },
    } as unknown as Request;

    const reqBob = {
      headers: { authorization: `Bearer ${user2Token}` },
      ip: sharedOfficeIp,
      socket: { remoteAddress: sharedOfficeIp },
    } as unknown as Request;

    expect(resolveClientIdentityKey(reqAlice)).toBe("user:org_corp:alice_1");
    expect(resolveClientIdentityKey(reqBob)).toBe("user:org_corp:bob_2");
    expect(resolveClientIdentityKey(reqAlice)).not.toBe(resolveClientIdentityKey(reqBob));
  });
});
