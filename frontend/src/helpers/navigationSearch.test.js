import { describe, expect, it } from "vitest";
import { getNavigationSearchIndex, searchNavigationItems } from "./navigationSearch";

const admin = permissions => ({ role: "ORG_ADMIN", permissions, features: { reports: true, sla: true } });
const find = (user, query, capabilities) => searchNavigationItems(getNavigationSearchIndex(user, capabilities), query);

describe("dashboard navigation search", () => {
  it("finds actions independently of dashboard cards", () => {
    const user = admin(["contacts:read", "contacts:write", "agents:read", "agents:write"]);
    expect(find(user, "add customer")[0].path).toBe("/super-admin/customers/create");
    expect(find(user, "import customer")[0].path).toBe("/super-admin/customers?action=import");
    expect(find(user, "upload employees")[0].path).toBe("/super-admin/agents?action=import");
    expect(find(user, "new employee")[0].path).toBe("/super-admin/agents/create");
  });

  it("requires both route and action permissions", () => {
    expect(find(admin(["contacts:read"]), "import customer")).toEqual([]);
    expect(find(admin(["contacts:write"]), "add customer")).toEqual([]);
    expect(find(admin(["contacts:read"]), "customers")[0].path).toBe("/super-admin/customers");
  });

  it("isolates portals and filters unavailable features", () => {
    const employee = { role: "EMPLOYEE", permissions: ["tickets:read", "tickets:create", "contacts:read", "contacts:write"] };
    expect(find(employee, "create ticket")[0].path).toBe("/agent/tickets/new");
    expect(find(employee, "import customer")).toEqual([]);
    expect(find(employee, "platform")).toEqual([]);
    expect(find(admin(["reports:read"]), "vendor performance", { vendors: false })).toEqual([]);
    expect(find(admin(["reports:read"]), "vendor performance", { vendors: true })[0].path).toContain("tab=vendors");
    expect(getNavigationSearchIndex(null)).toEqual([]);
    expect(find({ role: "PLATFORM_SUPER_ADMIN" }, "create company")[0].path).toBe("/platform/companies/new");
  });

  it("keeps organization-admin routes out of the employee portal", () => {
    const employee = { role: "EMPLOYEE", permissions: ["vendors:read", "vendors:write"] };
    expect(find(employee, "import vendor")).toEqual([]);
  });
});
