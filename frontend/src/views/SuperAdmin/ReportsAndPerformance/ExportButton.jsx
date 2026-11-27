import { useRef, useState } from "react";
import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";

/**
 * ReportsExportButton
 *
 * Props:
 *   reportType  – export route key (default: "leaderboard")
 *   filters     – query filters passed to the API { preset?, from?, to? }
 *   buttonLabel – override button label
 *   resourceName – override resource name used in file download label
 */
const ReportsExportButton = ({
  reportType = "leaderboard",
  filters = {},
  buttonLabel,
  resourceName,
}) => {
  const displayLabel = buttonLabel ?? `Export ${resourceName ?? reportType}`;

  const { exportData, loading, error } = useExportData(
    "/reports",
    resourceName ?? reportType,
    (format) => `/reports/export/${reportType}/${format}`,
  );
  const busyRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const handleExport = async (format) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setSubmitting(true);
    const mapped = { ...filters };
    try {
      return await exportData(format, mapped);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <ExportButton
      label={displayLabel}
      onExport={handleExport}
      loading={loading || submitting}
      error={error}
      formats={["excel", "csv"]}
    />
  );
};

export default ReportsExportButton;
