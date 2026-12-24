type SubscriptionWindow = {
  status: string;
  currentEnd: Date | null;
  trialEndsAt: Date | null;
  paymentMethod?: string | null;
};

/** Keep billing decisions consistent with the workspace access window. */
export function hasSubscriptionAccess(subscription: SubscriptionWindow | null | undefined, now = new Date()): boolean {
  if (!subscription) return false;
  const { status, currentEnd, trialEndsAt } = subscription;
  if (["trialing", "cancelled"].includes(status) && trialEndsAt && trialEndsAt > now) return true;
  if (["active", "authenticated", "trialing", "pending", "cancelled", "completed"].includes(status) &&
      currentEnd && currentEnd > now) return true;
  if (status === "pending" && currentEnd && currentEnd.getTime() + 3 * 86_400_000 > now.getTime()) return true;
  return status === "active" && !currentEnd && !trialEndsAt && subscription.paymentMethod === "platform_managed";
}
