import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma.mts", () => ({ prisma: {} }));

import { notificationScope } from "./service.mts";

describe("platform billing risk notification scope", () => {
  it("allows platform admins to see billing risk alerts while keeping them out of organization inboxes", async () => {
    const platformScope = await notificationScope({
      id: "platform_1", name: "Platform admin", role: "PLATFORM_SUPER_ADMIN", organizationId: null,
      isSystemAdmin: false, superAdminLevel: "LEVEL_1", tokenVersion: 1,
      permissions: [], planCode: null, features: null, orgRoleId: null, orgRoleName: null,
      orgRoleSlug: null, ticketVisibility: null,
    } as any);
    expect(platformScope).toMatchObject({
      recipientId: "platform_1", organizationId: null,
      OR: expect.arrayContaining([expect.objectContaining({ type: "BILLING_DUPLICATE_CHARGE", entityType: "OrganizationSubscriptionRisk" })]),
    });
  });
});
