import { Alert, Button, Spin } from "antd";
import { toUserMessage } from "@helpers/apiErrors";

/**
 * Standard loading / error gate for RTK Query (and similar) pages.
 */
export default function QueryStateBoundary({
  isLoading,
  isError,
  error,
  onRetry,
  loadingFallback,
  errorTitle = "Failed to load data",
  children,
}) {
  if (isLoading) {
    return (
      loadingFallback ?? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <Spin size="large" />
        </div>
      )
    );
  }

  if (isError) {
    return (
      <Alert
        type="error"
        showIcon
        message={errorTitle}
        description={toUserMessage(error)}
        action={
          onRetry ? (
            <Button size="small" onClick={onRetry}>
              Retry
            </Button>
          ) : null
        }
      />
    );
  }

  return children;
}
