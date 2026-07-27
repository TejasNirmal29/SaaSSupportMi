import type { Prisma } from "@prisma/client.ts";

/** Default taxonomy cloned into every new organization (idempotent). */
export async function seedOrgCategories(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  const customerTypes = [
    { name: "Internal", allowsProductCategory: true, isSystem: true },
    { name: "Branch", allowsProductCategory: true, isSystem: true },
    { name: "Other", allowsProductCategory: false, isSystem: true },
  ];
  for (const t of customerTypes) {
    await tx.customerType.upsert({
      where: {
        organizationId_name: { organizationId, name: t.name },
      },
      create: { ...t, organizationId, isActive: true },
      update: {
        allowsProductCategory: t.allowsProductCategory,
        isSystem: t.isSystem,
        isActive: true,
      },
    });
  }

  const customerCategories = [
    "IT",
    "HR",
    "Facilities",
    "Finance",
    "Admin",
    "Other",
  ];
  for (const name of customerCategories) {
    await tx.customerCategory.upsert({
      where: {
        organizationId_name: { organizationId, name },
      },
      create: {
        name,
        organizationId,
        isDefault: name === "IT",
      },
      update: {
        isDefault: name === "IT",
      },
    });
  }

  const productCategories = [
    { name: "Hardware", sortOrder: 1, isDefault: true, isOther: false },
    { name: "Software", sortOrder: 2, isDefault: false, isOther: false },
    { name: "Network", sortOrder: 3, isDefault: false, isOther: false },
    { name: "Access / Account", sortOrder: 4, isDefault: false, isOther: false },
    { name: "Other", sortOrder: 99, isDefault: false, isOther: true },
  ];
  for (const p of productCategories) {
    const pc = await tx.productCategory.upsert({
      where: {
        organizationId_name: { organizationId, name: p.name },
      },
      create: { ...p, organizationId },
      update: {
        sortOrder: p.sortOrder,
        isDefault: p.isDefault,
        isOther: p.isOther,
      },
    });

    const existingIssues = await tx.issueType.count({
      where: { productCategoryId: pc.id },
    });
    if (existingIssues === 0) {
      const issues =
        p.name === "Other"
          ? [{ name: "Other", isOther: true }]
          : [
              { name: "Not working", isOther: false },
              { name: "Slow / Performance", isOther: false },
              { name: "Request / Access", isOther: false },
              { name: "Other", isOther: true },
            ];
      let i = 0;
      for (const issue of issues) {
        await tx.issueType.create({
          data: {
            name: issue.name,
            isOther: issue.isOther,
            isDefault: i === 0,
            sortOrder: i++,
            productCategoryId: pc.id,
          },
        });
      }
    }
  }

  const jobTypes = [
    { name: "Incident", sortOrder: 1, isDefault: true, isOther: false },
    { name: "Request", sortOrder: 2, isDefault: false, isOther: false },
    { name: "Change", sortOrder: 3, isDefault: false, isOther: false },
    { name: "Other", sortOrder: 99, isDefault: false, isOther: true },
  ];
  for (const j of jobTypes) {
    await tx.jobType.upsert({
      where: {
        organizationId_name: { organizationId, name: j.name },
      },
      create: { ...j, organizationId },
      update: {
        sortOrder: j.sortOrder,
        isDefault: j.isDefault,
        isOther: j.isOther,
      },
    });
  }

  const ticketCategories = [
    { name: "IT", sortOrder: 0, isDefault: true },
    { name: "HR", sortOrder: 1, isDefault: false },
    { name: "Facilities", sortOrder: 2, isDefault: false },
    { name: "Finance", sortOrder: 3, isDefault: false },
    { name: "Admin", sortOrder: 4, isDefault: false },
    { name: "Other", sortOrder: 99, isDefault: false },
  ];
  for (const c of ticketCategories) {
    await tx.ticketCategory.upsert({
      where: {
        organizationId_name: { organizationId, name: c.name },
      },
      create: { ...c, organizationId },
      update: {
        sortOrder: c.sortOrder,
        isDefault: c.isDefault,
      },
    });
  }
}
