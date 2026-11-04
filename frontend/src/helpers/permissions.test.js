import { describe, expect, it } from "vitest";
import { hasPermission, homePathForRole, P } from "./permissions.js";

describe("frontend permissions", () => {
  it("homePathForRole maps the three system roles", () => {
    expect(homePathForRole("PLATFORM_SUPER_ADMIN")).toBe("/platform/home");
    expect(homePathForRole("ORG_ADMIN")).toBe("/super-admin/home");
    expect(homePathForRole("EMPLOYEE")).toBe("/agent/home");
  });

  it("hasPermission: owner full access; others by grant; platform never", () => {
    expect(
      hasPermission(
        { role: "PLATFORM_SUPER_ADMIN", permissions: [] },
        P.AUDIT_READ,
      ),
    ).toBe(false);

    expect(
      hasPermission({ isSystemAdmin: true, permissions: [] }, P.AUDIT_READ),
    ).toBe(false);

    // Org owner / system admin on org-admin portal: full access
    expect(
      hasPermission(
        {
          role: "ORG_ADMIN",
          orgRoleSlug: "org-owner",
          permissions: [],
        },
        P.BRANCHES_WRITE,
      ),
    ).toBe(true);
    expect(
      hasPermission(
        { role: "ORG_ADMIN", isSystemAdmin: true, permissions: [] },
        P.AUDIT_READ,
      ),
    ).toBe(true);

    // Limited org admin: only granted keys
    expect(
      hasPermission(
        {
          role: "ORG_ADMIN",
          orgRoleSlug: "administrator",
          permissions: [P.TICKETS_READ, P.BRANCHES_READ],
        },
        P.BRANCHES_READ,
      ),
    ).toBe(true);
    expect(
      hasPermission(
        {
          role: "ORG_ADMIN",
          orgRoleSlug: "administrator",
          permissions: [P.TICKETS_READ, P.BRANCHES_READ],
        },
        P.BRANCHES_WRITE,
      ),
    ).toBe(false);

    // Empty-permission ORG_ADMIN (non-owner) is blocked
    expect(
      hasPermission(
        { role: "ORG_ADMIN", orgRoleSlug: "administrator", permissions: [] },
        P.AUDIT_READ,
      ),
    ).toBe(false);

    expect(
      hasPermission({ permissions: [P.TICKETS_READ] }, P.TICKETS_READ),
    ).toBe(true);
    expect(
      hasPermission({ permissions: [P.TICKETS_READ] }, P.TICKETS_DELETE),
    ).toBe(false);
  });
});
