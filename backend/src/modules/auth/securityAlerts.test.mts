import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findUser: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/prisma.mts", () => ({ prisma: { user: { findUnique: mocks.findUser } } }));
vi.mock("@/utils/mailer.mts", () => ({ default: { sendSecurityAlert: mocks.send } }));
import { notifyAccountSecurity } from "./securityAlerts.mts";
import { backupCodeHash } from "./mfaBackup.mts";

beforeEach(() => vi.resetAllMocks());
describe("account security alerts", () => {
  it("includes only verified organization recovery addresses", async () => {
    mocks.findUser.mockResolvedValueOnce({ email: "primary@example.test", recoveryEmail: "backup@example.test",
      recoveryEmailVerifiedAt: new Date(), organizationId: "org" });
    await notifyAccountSecurity("user", "Your password changed.");
    expect(mocks.send).toHaveBeenCalledWith(["primary@example.test", "backup@example.test"], "Your password changed.");
    mocks.findUser.mockResolvedValueOnce({ email: "platform@example.test", recoveryEmail: "other@example.test",
      recoveryEmailVerifiedAt: new Date(), organizationId: null });
    await notifyAccountSecurity("platform", "Your MFA changed.");
    expect(mocks.send).toHaveBeenLastCalledWith(["platform@example.test"], "Your MFA changed.");
  });
  it("normalizes backup codes and rejects malformed values", () => {
    const code = "01234567-89abcdef-01234567-89abcdef";
    expect(backupCodeHash(code)).toBe(backupCodeHash(code.toUpperCase().replaceAll("-", "")));
    expect(backupCodeHash("123456")).toBeNull();
  });
});
