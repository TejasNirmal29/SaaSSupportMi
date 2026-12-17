import { prisma } from "@/lib/prisma.mts";
import MailService from "@/utils/mailer.mts";

export async function notifyAccountSecurity(userId: string, event: string) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: {
      email: true, recoveryEmail: true, recoveryEmailVerifiedAt: true, organizationId: true,
    } });
    if (!user) return;
    const recipients = [...new Set([user.email, ...(user.organizationId && user.recoveryEmailVerifiedAt && user.recoveryEmail ? [user.recoveryEmail] : [])])];
    await MailService.sendSecurityAlert(recipients, event);
  } catch { console.error("[mail] Account security alert delivery failed."); }
}
