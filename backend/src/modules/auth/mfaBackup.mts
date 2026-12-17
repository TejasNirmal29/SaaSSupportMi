import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client.ts";

export function backupCodeHash(code: string) {
  const normalized = code.replace(/[\s-]/g, "").toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(normalized)) return null;
  return createHash("sha256").update("supportmi-backup-v1:" + normalized).digest("hex");
}

/** Call inside the same transaction as enrollment or reauthentication checks. */
export async function replaceBackupCodes(tx: Prisma.TransactionClient, userId: string) {
  const codes = Array.from({ length: 10 }, () => randomBytes(16).toString("hex").match(/.{4}/g)!.join("-"));
  await tx.mfaBackupCode.deleteMany({ where: { userId } });
  await tx.mfaBackupCode.createMany({ data: codes.map(code => ({ userId, codeHash: backupCodeHash(code)! })) });
  return codes;
}
