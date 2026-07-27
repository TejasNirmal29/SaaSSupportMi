import { useState, useCallback } from "react";
import { useDebounce } from "use-debounce";

/**
 * Standard list-page pagination + debounced search state.
 * @param {{ debounceMs?: number, initialPage?: number, initialLimit?: number }} [options]
 */
export function useListPageState({
  debounceMs = 400,
  initialPage = 1,
  initialLimit = 10,
} = {}) {
  const [page, setPage] = useState(initialPage);
  const [limit, setLimit] = useState(initialLimit);
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, debounceMs);

  const onSearchChange = useCallback((value) => {
    setSearch(value);
    setPage(1);
  }, []);

  const resetSearch = useCallback(() => {
    setSearch("");
    setPage(1);
  }, []);

  const onTableChange = useCallback((nextPage, nextLimit) => {
    setPage(nextPage);
    if (nextLimit != null) setLimit(nextLimit);
  }, []);

  return {
    page,
    setPage,
    limit,
    setLimit,
    search,
    setSearch,
    debouncedSearch,
    onSearchChange,
    resetSearch,
    onTableChange,
  };
}
