import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request } from "express";
import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

const dummyHash = "$2b$10$B6CDhisfh47jPzVcSorAPet7ZlXWxeRxAVvqNLwftacf7U9MTo0xa";
const signingKey = () => crypto.createHash("sha256").update("supportmi-org-selection-v1:" + process.env.JWT_SECRET).digest();
const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const invalid = () => new AppError("Invalid credentials", 401);
type Match = { id: string; tokenVersion: number; organization: { name: string }; role: string; orgRole: { name: string; portalAccess: boolean } | null; mustSetPassword: boolean };

export async function matchOrgCredentials(email: string, password: string): Promise<Match[]> {
  const users = await prisma.user.findMany({
    where: { email, isActive: true, role: { in: ["ORG_ADMIN", "EMPLOYEE"] }, organization: { status: { not: "SUSPENDED" } } },
    select: { id: true, tokenVersion: true, role: true, passwordHash: true, mustSetPassword: true,
      organization: { select: { name: true } }, orgRole: { select: { name: true, portalAccess: true } } },
    take: 51,
  });
  // Bound bcrypt work and challenge size. Fail closed if an identity has unusually many accounts.
  if (users.length > 50) throw invalid();
  if (!users.length) await BcryptService.comparePassword(password, dummyHash);
  const matches: Match[] = [];
  for (const user of users) {
    const valid = await BcryptService.comparePassword(password, user.passwordHash);
    if (valid && user.organization && user.orgRole?.portalAccess !== false && !user.mustSetPassword)
      matches.push({ id: user.id, tokenVersion: user.tokenVersion, role: user.role,
        organization: user.organization, orgRole: user.orgRole, mustSetPassword: user.mustSetPassword });
  }
  return matches;
}

export async function createOrgSelection(matches: Match[], req: Request) {
  const nonce = crypto.randomBytes(32).toString("hex");
  const session = await prisma.authSession.create({ data: {
    userId: matches[0].id, challengeHash: hash(nonce), expiresAt: new Date(Date.now() + 300000),
    userAgent: (req.get("user-agent") || "Unknown device").slice(0, 300), ipAddress: req.ip?.slice(0, 64) || null,
  } });
  const challenge = jwt.sign({ sessionId: session.id, nonce, accounts: matches.map(({ id, tokenVersion }) => ({ id, tokenVersion })) },
    signingKey(), { audience: "supportmi-org-selection", algorithm: "HS256", expiresIn: "5m" });
  return { organizationSelectionRequired: true as const, challenge,
    organizations: matches.map(m => ({ userId: m.id, name: m.organization.name, role: m.orgRole?.name || m.role })) };
}

export async function consumeOrgSelection(challenge: string, userId: string) {
  let data: { sessionId: string; nonce: string; accounts: { id: string; tokenVersion: number }[] };
  try { data = jwt.verify(challenge, signingKey(), { audience: "supportmi-org-selection", algorithms: ["HS256"] }) as typeof data; }
  catch { throw invalid(); }
  const account = Array.isArray(data.accounts) && data.accounts.find(a => a.id === userId);
  if (!account || !data.sessionId || !data.nonce) throw invalid();
  const consumed = await prisma.authSession.updateMany({ where: {
    id: data.sessionId, userId: data.accounts[0].id, challengeHash: hash(data.nonce), revokedAt: null, expiresAt: { gt: new Date() },
  }, data: { revokedAt: new Date() } });
  if (!consumed.count) throw invalid();
  return account;
}
