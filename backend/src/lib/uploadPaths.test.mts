import { describe, expect, it } from "vitest";
import { sanitizeProofPhotoUrls } from "./uploadPaths.mts";
import {
  hasPermission,
  P,
  defaultPermissionsForRole,
} from "./permissions.mts";

describe("sanitizeProofPhotoUrls", () => {
  it("allows relative tickets/proofs paths", () => {
    expect(
      sanitizeProofPhotoUrls(["tickets/proofs/2026/01/01/a.jpg"]),
    ).toEqual(["tickets/proofs/2026/01/01/a.jpg"]);
  });

  it("allows org-sharded proofs paths", () => {
    expect(
      sanitizeProofPhotoUrls([
        "orgs/org1/tickets/proofs/2026/01/01/12/a.jpg",
      ]),
    ).toEqual(["orgs/org1/tickets/proofs/2026/01/01/12/a.jpg"]);
  });

  it("rejects path traversal and absolute paths", () => {
    expect(
      sanitizeProofPhotoUrls([
        "../etc/passwd",
        "/etc/passwd",
        "tickets/proofs/../../secret",
        "customers/gst/x.png",
      ]),
    ).toEqual([]);
  });
});

describe("permissions", () => {
  it("grants org-owner-like defaults for system org admin", () => {
    const perms = defaultPermissionsForRole("ORG_ADMIN", true);
    expect(perms).toContain(P.ROLES_MANAGE);
    expect(perms).toContain(P.TICKETS_READ);
  });

  it("hasPermission matches any listed key", () => {
    expect(hasPermission([P.TICKETS_READ], P.TICKETS_READ)).toBe(true);
    expect(hasPermission([P.TICKETS_READ], [P.TICKETS_DELETE, P.TICKETS_READ])).toBe(
      true,
    );
    expect(hasPermission([P.TICKETS_READ], P.TICKETS_DELETE)).toBe(false);
  });
});
