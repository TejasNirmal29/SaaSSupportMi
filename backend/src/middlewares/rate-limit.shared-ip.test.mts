import { afterAll, describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { globalRateLimiter, resolveClientIdentityKey } from "@/middlewares/rate-limit.middleware.mts";

const secret = "rate-limit-test-signing-secret";
const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = secret;
const sharedIp = "203.0.113.195";

function token(id: string, organizationId: string | null, options: jwt.SignOptions = {}) {
  return jwt.sign({ id, organizationId, role: organizationId ? "ORG_ADMIN" : "PLATFORM_SUPER_ADMIN" }, secret, {
    algorithm: "HS256", issuer: "saassupportmi", audience: "saassupportmi-api", expiresIn: "1h", ...options,
  });
}

function request(auth?: string, url = "/api/v1/customers") {
  return {
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    ip: sharedIp,
    socket: { remoteAddress: sharedIp },
    method: "GET",
    url,
  } as unknown as Request;
}

function response() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown;
  let done: () => void = () => {};
  const res = {
    headersSent: false,
    setHeader(name: string, value: string) { headers[name.toLowerCase()] = value; return this; },
    getHeader(name: string) { return headers[name.toLowerCase()]; },
    status(code: number) { statusCode = code; return this; },
    json(value: unknown) { body = value; done(); return this; },
  } as unknown as Response;
  return { res, headers, setDone(callback: () => void) { done = callback; }, get status() { return statusCode; }, get body() { return body as { retryAfter?: number } | undefined; } };
}

async function hit(auth?: string, url?: string) {
  const req = request(auth, url);
  const result = response();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("rate limiter did not finish")), 5_000);
    const done = () => { clearTimeout(timer); resolve(); };
    result.setDone(done);
    Promise.resolve(globalRateLimiter(req, result.res, (error?: unknown) => {
      if (error) { clearTimeout(timer); reject(error); }
      else done();
    })).catch((error) => { clearTimeout(timer); reject(error); });
  });
  return { req, ...result };
}

afterAll(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

describe("global rate limiter identity verification and shared-IP workload", () => {
  it("uses verified user and tenant claims; invalid, expired, forged, manipulated, and anonymous auth stays on IP key", () => {
    const alpha = token("user_alpha", "org_shared");
    const beta = token("user_beta", "org_shared");
    expect(resolveClientIdentityKey(request(alpha))).toBe("user:org_shared:user_alpha");
    expect(resolveClientIdentityKey(request(beta))).toBe("user:org_shared:user_beta");

    const forged = jwt.sign({ id: "victim", organizationId: "victim-org", role: "ORG_ADMIN" }, "attacker-secret");
    const expired = token("expired-user", "org_shared", { expiresIn: -1 });
    const original = token("user_alpha", "org_shared").split(".");
    const payload = JSON.parse(Buffer.from(original[1], "base64url").toString());
    payload.id = "forged-user";
    payload.organizationId = "other-tenant";
    original[1] = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const manipulated = original.join(".");

    for (const invalid of [forged, expired, manipulated, "not-a-jwt"]) {
      expect(resolveClientIdentityKey(request(invalid))).toBe(sharedIp);
    }
    expect(resolveClientIdentityKey(request())).toBe(sharedIp);
    expect(resolveClientIdentityKey(request("Bearer "))).toBe(sharedIp);
  });

  it("allows sustained mixed dashboard/import traffic per verified user on a shared IP and reports actual reset time", async () => {
    const alpha = token("workload_alpha", "org_workload");
    const beta = token("workload_beta", "org_workload");
    const urls = [
      ...Array.from({ length: 800 }, () => "/api/v1/dashboard/summary"),
      ...Array.from({ length: 60 }, () => "/api/v1/customers/import/validate"),
      ...Array.from({ length: 60 }, () => "/api/v1/agents/import/validate"),
      ...Array.from({ length: 80 }, () => "/api/v1/tickets"),
    ];
    for (const url of urls) expect((await hit(alpha, url)).status).toBe(200);
    for (let index = 0; index < 1_000; index += 1) expect((await hit(beta, "/api/v1/dashboard/summary")).status).toBe(200);

    const limited = await hit(alpha, "/api/v1/customers/import/validate");
    expect(limited.status).toBe(429);
    const retryAfter = Number(limited.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(800);
    expect(limited.body?.retryAfter).toBe(retryAfter);
  }, 30_000);
});
