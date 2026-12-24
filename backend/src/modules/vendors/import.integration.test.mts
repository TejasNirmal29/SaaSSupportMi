import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma, pool } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { importVendors, vendorImportCommitDto, validateVendorImport } from "./import-service.mts";
import { vendorService } from "./service.mts";

getIntegrationTestDatabaseUrl();
const suffix = randomUUID().slice(0, 8);
let planId: string, orgId: string, otherId: string, actor: JWTPayload;
const row = (code: string, rowNumber = 2) => ({
  rowNumber, code, name: `Vendor ${code}`, contactPerson: "Asha Rao", email: "primary@example.test",
  additionalEmails: "backup@example.test;PRIMARY@example.test", serviceCategories: "HVAC;Electrical",
});
const input = (rows: ReturnType<typeof row>[], idempotencyKey: string = randomUUID(), confirmPartial = false) =>
  vendorImportCommitDto.parse({ rows, idempotencyKey, confirmPartial });

describe("Vendor import on isolated PostgreSQL", () => {
  beforeAll(async () => {
    const identity = await pool.query("SELECT current_database() AS db, current_user AS role");
    expect(identity.rows[0].db).toContain("test");
    expect(identity.rows[0].role).toBe("test_admin");
    planId = (await prisma.plan.create({ data: { code: `VIMPORT-${suffix}`, name: "Test", featureReports: true } })).id;
    orgId = (await prisma.organization.create({ data: { name: "Vendor test", slug: `vendor-import-${suffix}`, planId, monthKey: 202612 } })).id;
    otherId = (await prisma.organization.create({ data: { name: "Other", slug: `vendor-other-${suffix}`, planId, monthKey: 202612 } })).id;
    const user = await prisma.user.create({ data: { organizationId: orgId, name: "Test Admin",
      email: `vendor-${suffix}@example.test`, phone: suffix, passwordHash: "test", role: "ORG_ADMIN" } });
    actor = { id: user.id, name: user.name, organizationId: orgId, role: "ORG_ADMIN",
      isSystemAdmin: false, tokenVersion: 0 } as JWTPayload;
  }, 30000);
  afterAll(async () => {
    const ids = [orgId, otherId].filter(Boolean);
    if (ids.length) {
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.vendor.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    }
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    await prisma.$disconnect(); await pool.end();
  });

  it("creates vendors and authorized contacts once, with stable replay", async () => {
    const request = input([row("vnd-1")]);
    const result = await importVendors(request, actor);
    expect(result).toMatchObject({ imported: 1, skipped: 0, failed: 0 });
    expect(await importVendors(request, actor)).toMatchObject({ imported: 1, replayed: true });
    await expect(importVendors(input([row("different")], request.idempotencyKey), actor))
      .rejects.toMatchObject({ statusCode: 409 });
    const vendor = await prisma.vendor.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: orgId, code: "VND-1" } }, include: { contacts: true },
    });
    expect(vendor.contacts.map(c => c.email).sort()).toEqual(["backup@example.test", "primary@example.test"]);
    expect(await prisma.vendorAccessGrant.count({ where: { vendorId: vendor.id } })).toBe(0);
    expect(await prisma.auditLog.findFirst({ where: { entityId: vendor.id, entityType: "Vendor" } }))
      .toMatchObject({ action: "VENDOR_IMPORTED" });
  });

  it("handles concurrent requests, duplicate rows and tenant isolation", async () => {
    const results = await Promise.all([
      importVendors(input([row("race")]), actor), importVendors(input([row("RACE")]), actor),
    ]);
    expect(results.reduce((sum, r) => sum + r.imported, 0)).toBe(1);
    expect(results.reduce((sum, r) => sum + r.skipped, 0)).toBe(1);
    const duplicate = await importVendors(input([row("dup"), row(" DUP ", 3)]), actor);
    expect(duplicate).toMatchObject({ imported: 0, skipped: 2 });
    const other = await importVendors(input([row("vnd-1")]), { ...actor, organizationId: otherId });
    expect(other.imported).toBe(1);
    expect((await validateVendorImport([row("vnd-1")], actor)).rows[0].status).toBe("duplicate");
  });

  it("requires explicit partial confirmation and leaves existing records unchanged", async () => {
    const rows = [row("partial"), { ...row("bad", 3), email: "invalid" }, row("vnd-1", 4)];
    await expect(importVendors(input(rows), actor)).rejects.toMatchObject({ statusCode: 422 });
    expect(await prisma.vendor.count({ where: { organizationId: orgId, code: "PARTIAL" } })).toBe(0);
    expect(await importVendors(input(rows, randomUUID(), true), actor))
      .toMatchObject({ imported: 1, failed: 1, skipped: 1 });
    const existing = await prisma.vendor.findUniqueOrThrow({ where: { organizationId_code: { organizationId: orgId, code: "VND-1" } } });
    expect(existing.name).toBe("Vendor vnd-1");
  });

  it("preserves regular add, edit and deactivate", async () => {
    const created = await vendorService.create(actor, { name: "Manual vendor", code: "manual",
      contactPerson: "Test Contact", email: "manual@example.test" });
    const edited = await vendorService.update(actor, created.id, { contactPerson: "Updated Contact" });
    expect(edited.contactPerson).toBe("Updated Contact");
    expect((await vendorService.deactivate(actor, created.id)).isActive).toBe(false);
    const actions = await prisma.auditLog.findMany({ where: { entityId: created.id, entityType: "Vendor" }, orderBy: { createdAt: "asc" } });
    expect(actions.map(row => row.action).sort()).toEqual(["VENDOR_CREATED", "VENDOR_DEACTIVATED", "VENDOR_UPDATED"]);
  });

  it("protects templates, preview and commit over HTTP", async () => {
    vi.stubEnv("JWT_SECRET", randomUUID()); vi.stubEnv("PASSWORD_RESET_SECRET", randomUUID());
    const [{ default: express }, { default: router }, { default: jwt }] = await Promise.all([
      import("express"), import("./router.mts"), import("@/lib/jwt.mts"),
    ]);
    const role = await prisma.orgRole.create({ data: { organizationId: orgId, name: "Vendor reader",
      slug: "vendor-reader", baseRole: "ORG_ADMIN", permissions: ["vendors:read"] } });
    await prisma.user.update({ where: { id: actor.id }, data: { orgRoleId: role.id } });
    const session = await prisma.authSession.create({ data: { userId: actor.id, expiresAt: new Date(Date.now() + 600000) } });
    const token = jwt.sign({ ...actor, sessionId: session.id });
    const app = express(); app.use(express.json()); app.use("/vendors", router);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    const base = `http://127.0.0.1:${address.port}/vendors`;
    const headers = { authorization: `Bearer ${token}` };
    try {
      expect((await fetch(base + "/import/template.csv")).status).toBe(401);
      expect((await fetch(base + "/import/template.csv", { headers })).status).toBe(403);
      await prisma.orgRole.update({ where: { id: role.id }, data: { permissions: ["vendors:read", "vendors:write"] } });
      expect((await fetch(base + "/import/template.xlsx", { headers })).status).toBe(200);
      const form = new FormData();
      form.append("file", new Blob(["Vendor Code,Vendor Name,Contact Person,Primary Email\nHTTP,HTTP Vendor,Asha Rao,http@example.test"]), "vendors.csv");
      const response = await fetch(base + "/import/preview", { method: "POST", headers, body: form });
      expect(response.status).toBe(200);
      expect((await response.json() as any).data.rows[0].status).toBe("valid");
      const commit = await fetch(base + "/import", { method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(input([row("http")])),
      });
      expect(commit.status).toBe(200);
      const bad = new FormData(); bad.append("file", new Blob(["bad"]), "bad.exe");
      expect((await fetch(base + "/import/preview", { method: "POST", headers, body: bad })).status).toBe(415);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      vi.unstubAllEnvs();
    }
  }, 30000);
});
