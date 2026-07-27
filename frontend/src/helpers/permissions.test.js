import { describe, expect, it } from "vitest";
import { hasPermission, homePathForRole, P } from "./permissions.js";

describe("frontend permissions", () => {
  it("homePathForRole maps the three system roles", () => {
    expect(homePathForRole("PLATFORM_SUPER_ADMIN")).toBe("/platform/home");
    expect(homePathForRole("ORG_ADMIN")).toBe("/super-admin/home");
    expect(homePathForRole("EMPLOYEE")).toBe("/agent/home");
  });

  it("hasPermission respects isSystemAdmin and PLATFORM_SUPER_ADMIN", () => {
    expect(hasPermission({ isSystemAdmin: true, permissions: [] }, P.AUDIT_READ)).toBe(
      true,
    );
    expect(
      hasPermission(
        { role: "PLATFORM_SUPER_ADMIN", permissions: [] },
        P.AUDIT_READ,
      ),
    ).toBe(true);
    expect(
      hasPermission({ permissions: [P.TICKETS_READ] }, P.TICKETS_DELETE),
    ).toBe(false);
  });
});
