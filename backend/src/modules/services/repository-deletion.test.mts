import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, tx } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    issueType: { count: vi.fn() },
    productCategory: { delete: vi.fn() },
    ticket: { count: vi.fn() },
    cannedResponse: { count: vi.fn() },
    ticketCategory: { delete: vi.fn() },
  };
  return { tx, prisma: { $transaction: vi.fn() } };
});

vi.mock("@/lib/prisma.mts", () => ({ prisma }));

import {
  productCategoryRepository,
  ticketCategoryRepository,
} from "./repository.mts";

describe("catalog repository deletion safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(tx));
    tx.$queryRaw.mockResolvedValue([{ id: "category-1", isDefault: false, isOther: false }]);
    tx.issueType.count.mockResolvedValue(0);
    tx.ticket.count.mockResolvedValue(0);
    tx.cannedResponse.count.mockResolvedValue(0);
  });

  it("blocks Product Category deletion while Issue Types depend on it", async () => {
    tx.issueType.count.mockResolvedValue(2);

    await expect(productCategoryRepository.deleteIfUnused("category-1")).resolves.toMatchObject({
      exists: true,
      issueTypeCount: 2,
    });

    expect(tx.productCategory.delete).not.toHaveBeenCalled();
  });

  it("allows deleting a non-default Product Category only after its Issue Types are gone", async () => {
    await expect(productCategoryRepository.deleteIfUnused("category-1")).resolves.toMatchObject({
      exists: true,
      issueTypeCount: 0,
    });

    expect(tx.productCategory.delete).toHaveBeenCalledWith({ where: { id: "category-1" } });
  });

  it("blocks Ticket Category deletion while tickets reference it", async () => {
    tx.ticket.count.mockResolvedValue(1);

    await expect(ticketCategoryRepository.deleteIfUnused("category-1")).resolves.toMatchObject({
      exists: true,
      ticketCount: 1,
      cannedResponseCount: 0,
    });

    expect(tx.ticketCategory.delete).not.toHaveBeenCalled();
  });

  it("blocks Ticket Category deletion while canned responses reference it", async () => {
    tx.cannedResponse.count.mockResolvedValue(1);

    await expect(ticketCategoryRepository.deleteIfUnused("category-1")).resolves.toMatchObject({
      exists: true,
      ticketCount: 0,
      cannedResponseCount: 1,
    });

    expect(tx.ticketCategory.delete).not.toHaveBeenCalled();
  });

  it("preserves default Ticket Categories and permits only unused, non-default deletion", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "category-1", isDefault: true }]);
    await expect(ticketCategoryRepository.deleteIfUnused("category-1")).resolves.toMatchObject({
      exists: true,
      isDefault: true,
    });
    expect(tx.ticketCategory.delete).not.toHaveBeenCalled();

    tx.$queryRaw.mockResolvedValueOnce([{ id: "category-2", isDefault: false }]);
    await expect(ticketCategoryRepository.deleteIfUnused("category-2")).resolves.toMatchObject({
      exists: true,
      isDefault: false,
      ticketCount: 0,
      cannedResponseCount: 0,
    });
    expect(tx.ticketCategory.delete).toHaveBeenCalledWith({ where: { id: "category-2" } });
  });
});
