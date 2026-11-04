import { beforeAll, describe, expect, it } from "vitest";

describe("assertOrgOwnership (tenant isolation)", () => {
  let assertOrgOwnership: typeof import("./orgGuard.mts").assertOrgOwnership;
  let AppError: typeof import("@/middlewares/error.middleware.mts").AppError;

  beforeAll(async () => {
    process.env.DATABASE_URL ||=
      "postgresql://test:test@127.0.0.1:5432/saassupportmi_test";
    ({ assertOrgOwnership } = await import("./orgGuard.mts"));
    ({ AppError } = await import("@/middlewares/error.middleware.mts"));
  });

  const actor = {
    organizationId: "org_a",
    id: "u1",
    role: "ORG_ADMIN",
  } as const;

  it("allows matching organizationId", async () => {
    expect(() =>
      assertOrgOwnership("org_a", actor as never),
    ).not.toThrow();
  });

  it("rejects cross-tenant access", async () => {
    expect(() => assertOrgOwnership("org_b", actor as never)).toThrow(AppError);
  });
});

describe("org-sharded upload paths", () => {
  it("builds and sanitizes org-relative ticket paths", async () => {
    const { sanitizeProofPhotoUrls, orgTicketUploadRel } = await import(
      "./uploadPaths.mts"
    );
    expect(orgTicketUploadRel("org_abc", "proofs")).toBe(
      "orgs/org_abc/tickets/proofs",
    );
    expect(
      sanitizeProofPhotoUrls([
        "orgs/org_abc/tickets/proofs/2026/01/01/12/a.jpg",
        "tickets/proofs/legacy.jpg",
        "../escape",
      ]),
    ).toEqual([
      "orgs/org_abc/tickets/proofs/2026/01/01/12/a.jpg",
      "tickets/proofs/legacy.jpg",
    ]);
  });

  it("sanitizes attachment urls for org", async () => {
    const { sanitizeAttachmentUrl } = await import("./uploadPaths.mts");
    expect(
      sanitizeAttachmentUrl(
        "orgs/org_a/tickets/attachments/2026/01/01/12/a.pdf",
        "org_a",
      ),
    ).toBe("orgs/org_a/tickets/attachments/2026/01/01/12/a.pdf");
    expect(
      sanitizeAttachmentUrl("orgs/org_b/tickets/attachments/x.pdf", "org_a"),
    ).toBeNull();
    expect(sanitizeAttachmentUrl("../etc/passwd", "org_a")).toBeNull();
  });
});
