import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tx: { $queryRaw: vi.fn(), user: { findFirst: vi.fn(), update: vi.fn() },
    authSession: { findFirst: vi.fn() }, recoveryEmailChallenge: {
      findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), create: vi.fn(), update: vi.fn(),
    } },
  status: vi.fn(), reauth: vi.fn(), sendCode: vi.fn(), notice: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: {
  $transaction: (fn: (tx: typeof mocks.tx) => unknown) => fn(mocks.tx),
  user: { findFirst: mocks.status }, recoveryEmailChallenge: mocks.tx.recoveryEmailChallenge,
} }));
vi.mock("./security.mts", () => ({ verifyRecoveryReauthentication: mocks.reauth }));
vi.mock("@/utils/mailer.mts", () => ({ default: { sendRecoveryEmailCode: mocks.sendCode, sendRecoveryEmailChanged: mocks.notice } }));
import { requestRecoveryEmail, verifyRecoveryEmail, recoveryStatus } from "./recoveryEmail.mts";

const user = { id: "u", email: "primary@example.test", role: "ORG_ADMIN", tokenVersion: 2,
  passwordHash: "hash", mfaSecret: null, recoveryEmail: "old@example.test", recoveryEmailVerifiedAt: new Date() };
const tx = mocks.tx;
const challenge = tx.recoveryEmailChallenge;
let pending: any;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RECOVERY_EMAIL_OTP_SECRET", "a".repeat(64));
  tx.user.findFirst.mockResolvedValue(user);
  tx.authSession.findFirst.mockResolvedValue({ id: "s" });
  mocks.reauth.mockResolvedValue({ tokenVersion: 2, passwordHash: "hash", mfaSecret: null });
  challenge.findMany.mockResolvedValue([]);
  challenge.create.mockImplementation(async ({ data }) => { pending = { ...data, attempts: 0, consumedAt: null }; });
  mocks.sendCode.mockResolvedValue(undefined);
  mocks.notice.mockResolvedValue(undefined);
});

describe("recovery email", () => {
  it("shows the organization policy only to administrators", async () => {
    const organization = { settings: { security: { recoveryEmailRequiredForAdmins: true } } };
    mocks.status.mockResolvedValueOnce({ ...user, organization })
      .mockResolvedValueOnce({ ...user, role: "EMPLOYEE", organization })
      .mockResolvedValueOnce({ ...user, organization: { settings: {} } });
    expect((await recoveryStatus("u", "org")).adminReminder).toBe(true);
    expect((await recoveryStatus("u", "org")).adminReminder).toBe(false);
    expect((await recoveryStatus("u", "org")).adminReminder).toBe(false);
  });
  it("keeps the old address until a session-bound code is verified and returns no code", async () => {
    const result = await requestRecoveryEmail("u", "org", "s", " NEW@example.test ", "password");
    expect(result).not.toHaveProperty("code");
    expect(pending.targetEmail).toBe("new@example.test");
    expect(pending.codeHash).not.toBe(mocks.sendCode.mock.calls[0][1]);
    expect(tx.user.update).not.toHaveBeenCalled();
    challenge.findFirst.mockResolvedValue(pending);
    const code = mocks.sendCode.mock.calls[0][1];
    await expect(verifyRecoveryEmail("u", "org", "s", result.challengeId, code)).resolves.toMatchObject({ verified: true });
    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ recoveryEmail: "new@example.test" }) }));
    expect(mocks.notice).toHaveBeenCalledWith("old@example.test");
    expect(challenge.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: "u", sessionId: "s" }) }));
  });

  it("rejects the primary email, missing sessions and excessive requests", async () => {
    await expect(requestRecoveryEmail("u", "org", "s", user.email, "password")).rejects.toMatchObject({ statusCode: 400 });
    tx.authSession.findFirst.mockResolvedValueOnce(null);
    await expect(requestRecoveryEmail("u", "org", "s", "new@example.test", "password")).rejects.toMatchObject({ statusCode: 401 });
    challenge.findMany.mockResolvedValueOnce([{ createdAt: new Date() }]);
    await expect(requestRecoveryEmail("u", "org", "s", "new@example.test", "password")).rejects.toMatchObject({ statusCode: 429 });
  });

  it("counts invalid codes and rejects expired or unavailable challenges", async () => {
    await requestRecoveryEmail("u", "org", "s", "new@example.test", "password");
    challenge.findFirst.mockResolvedValueOnce(pending).mockResolvedValueOnce(null);
    await expect(verifyRecoveryEmail("u", "org", "s", pending.id, "000000")).rejects.toMatchObject({ statusCode: 400 });
    expect(challenge.update).toHaveBeenCalledWith(expect.objectContaining({ data: { attempts: { increment: 1 } } }));
    await expect(verifyRecoveryEmail("u", "org", "s", pending.id, "000000")).rejects.toMatchObject({ statusCode: 400 });
  });

  it("invalidates failed deliveries and excludes platform accounts", async () => {
    mocks.sendCode.mockRejectedValueOnce(Error("SMTP failure"));
    await expect(requestRecoveryEmail("u", "org", "s", "new@example.test", "password")).rejects.toMatchObject({ statusCode: 503 });
    expect(challenge.updateMany).toHaveBeenCalledTimes(2);
    mocks.status.mockResolvedValue(null);
    await expect(recoveryStatus("other", "org")).rejects.toMatchObject({ statusCode: 403 });
  });
});
