import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSelector } from "react-redux";
import { useGetMyBranchesQuery } from "@redux/api/branchesApi";

const BranchContext = createContext(null);

const STORAGE_KEY = "saassupportmi:branch";

export function BranchProvider({ children }) {
  const { token, user } = useSelector((state) => state.auth ?? {});
  const isOrgUser = Boolean(
    token &&
      user &&
      user.organizationId &&
      (user.role === "ORG_ADMIN" || user.role === "EMPLOYEE"),
  );

  const {
    data: meData,
    isLoading,
    isFetching,
    isError,
    isSuccess,
    refetch,
  } = useGetMyBranchesQuery(undefined, { skip: !isOrgUser });

  const branches = meData?.branches ?? [];
  const canViewAll = Boolean(meData?.canViewAll);
  const primaryBranchId = meData?.primaryBranchId ?? null;
  const defaultBranchId = meData?.defaultBranchId ?? null;

  const [selectedBranchId, setSelectedBranchIdState] = useState(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!isOrgUser) {
      setHydrated(false);
      setSelectedBranchIdState(null);
      return;
    }

    // Failed fetch: still hydrate so lists don't spin forever
    if (isError) {
      setSelectedBranchIdState(null);
      setHydrated(true);
      return;
    }

    if (!isSuccess || !meData) return;

    const stored = localStorage.getItem(STORAGE_KEY);
    const allowedIds = new Set(branches.map((b) => b.id));

    let next = null;
    if (stored === "all" && canViewAll) {
      next = null;
    } else if (stored && allowedIds.has(stored)) {
      next = stored;
    } else if (primaryBranchId && allowedIds.has(primaryBranchId)) {
      next = primaryBranchId;
    } else if (defaultBranchId && allowedIds.has(defaultBranchId)) {
      next = defaultBranchId;
    } else {
      next = branches[0]?.id ?? null;
    }

    setSelectedBranchIdState(next);
    setHydrated(true);
  }, [
    isOrgUser,
    meData,
    canViewAll,
    branches,
    primaryBranchId,
    defaultBranchId,
    isError,
    isSuccess,
  ]);

  useEffect(() => {
    if (!token) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [token]);

  const setSelectedBranchId = useCallback(
    (id) => {
      if (id === null || id === "all") {
        if (!canViewAll) return;
        localStorage.setItem(STORAGE_KEY, "all");
        setSelectedBranchIdState(null);
        return;
      }
      localStorage.setItem(STORAGE_KEY, id);
      setSelectedBranchIdState(id);
    },
    [canViewAll],
  );

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  /** List/report query: concrete id, "all", or undefined until hydrated. */
  const branchQueryParam = useMemo(() => {
    if (!hydrated) return undefined;
    if (selectedBranchId) return selectedBranchId;
    if (canViewAll) return "all";
    // No memberships and can't view all — treat as empty scope
    if (!branches.length) return undefined;
    return selectedBranchId ?? undefined;
  }, [hydrated, selectedBranchId, canViewAll, branches.length]);

  /** Create forms — never "all". */
  const createBranchId = useMemo(() => {
    if (selectedBranchId) return selectedBranchId;
    return primaryBranchId || defaultBranchId || branches[0]?.id || null;
  }, [selectedBranchId, primaryBranchId, defaultBranchId, branches]);

  const membershipError = Boolean(
    hydrated && !canViewAll && branches.length === 0,
  );

  const value = useMemo(
    () => ({
      branches,
      selectedBranchId,
      selectedBranch,
      setSelectedBranchId,
      canViewAll,
      primaryBranchId,
      defaultBranchId,
      branchQueryParam,
      createBranchId,
      hydrated,
      membershipError,
      isLoading: isLoading || isFetching,
      isError,
      refetch,
    }),
    [
      branches,
      selectedBranchId,
      selectedBranch,
      setSelectedBranchId,
      canViewAll,
      primaryBranchId,
      defaultBranchId,
      branchQueryParam,
      createBranchId,
      hydrated,
      membershipError,
      isLoading,
      isFetching,
      isError,
      refetch,
    ],
  );

  return (
    <BranchContext.Provider value={value}>{children}</BranchContext.Provider>
  );
}

export function useBranch() {
  const ctx = useContext(BranchContext);
  if (!ctx) {
    return {
      branches: [],
      selectedBranchId: null,
      selectedBranch: null,
      setSelectedBranchId: () => {},
      canViewAll: false,
      primaryBranchId: null,
      defaultBranchId: null,
      branchQueryParam: undefined,
      createBranchId: null,
      hydrated: false,
      membershipError: false,
      isLoading: false,
      isError: false,
      refetch: () => {},
    };
  }
  return ctx;
}

export default BranchContext;
