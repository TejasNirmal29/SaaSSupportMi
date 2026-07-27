import { describe, expect, it } from "vitest";
import { hasPermission, homePathForRole, P } from "./permissions.js";

describe("frontend permissions", () => {
  it("homePathForRole maps the three system roles", () => {
    expect(homePathForRole("PLATFORM_SUPER_ADMIN")).toBe("/platform/home");
    expect(homePathForRole("ORG_ADMIN")).toBe("/super-admin/home");
    expect(homePathForRole("EMPLOYEE")).toBe("/agent/home");
  });

  it("hasPermission: ORG_ADMIN full access; platform never; employee by grant", () => {
    // Platform operators do not hold org permission keys
    expect(
      hasPermission(
        { role: "PLATFORM_SUPER_ADMIN", permissions: [] },
        P.AUDIT_READ,
      ),
    ).toBe(false);

    // isSystemAdmin alone is not enough — must be ORG_ADMIN for portal grants
    expect(
      hasPermission({ isSystemAdmin: true, permissions: [] }, P.AUDIT_READ),
    ).toBe(false);

    expect(
      hasPermission({ role: "ORG_ADMIN", permissions: [] }, P.AUDIT_READ),
    ).toBe(true);

    expect(
      hasPermission({ permissions: [P.TICKETS_READ] }, P.TICKETS_READ),
    ).toBe(true);
    expect(
      hasPermission({ permissions: [P.TICKETS_READ] }, P.TICKETS_DELETE),
    ).toBe(false);
  });
});
