/** Shared list pagination helpers for `{ data, meta }` responses. */

export type PaginationInput = {
  page?: number;
  limit?: number;
};

export type PaginationMeta = {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export function parsePagination(input: PaginationInput = {}) {
  const page = Math.max(1, Number(input.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(input.limit) || 10));
  return {
    page,
    limit,
    skip: (page - 1) * limit,
    take: limit,
  };
}

export function buildPaginatedResult<T>(
  data: T[],
  opts: { page: number; limit: number; total: number },
) {
  const { page, limit, total } = opts;
  return {
    data,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit) || 1),
    } satisfies PaginationMeta,
  };
}
