import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import FilterBar from "./FilterBar";
import TableCard from "./TableCard";
import QueryStateBoundary from "./QueryStateBoundary";
import TableSkeleton from "./TableSkeleton";

/**
 * Standard org/platform list page shell
 * (PageShell + FilterBar + TableCard around DataTable).
 */
export default function ListPageLayout({
  title,
  subtitle,
  roleTag,
  backPath = "/super-admin/home",
  extra,
  filters,
  children,
  wrapTable = true,
  isLoading = false,
  isError = false,
  error,
  onRetry,
  errorTitle = "Failed to load data",
}) {
  return (
    <AppLayout>
      <PageShell
        title={title}
        subtitle={subtitle}
        roleTag={roleTag}
        backPath={backPath}
        extra={extra}
      >
        {filters ? <FilterBar>{filters}</FilterBar> : null}
        <QueryStateBoundary
          isLoading={isLoading}
          isError={isError}
          error={error}
          onRetry={onRetry}
          errorTitle={errorTitle}
          loadingFallback={<TableSkeleton />}
        >
          {wrapTable ? <TableCard>{children}</TableCard> : children}
        </QueryStateBoundary>
      </PageShell>
    </AppLayout>
  );
}
