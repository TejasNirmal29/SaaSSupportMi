import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";
import { dateRangeToParams } from "@utils/exportUtils";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);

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

  const handleExport = async (format, dateRange) => {
    const dateParams = dateRange ? dateRangeToParams(dateRange) : {};
    const mapped = { ...filters };

    // Map date range to API params
    if (dateParams.fromDate || dateParams.toDate) {
      delete mapped.preset;
      if (dateParams.fromDate)
        mapped.from = dayjs(dateParams.fromDate)
          .utc()
          .startOf("day")
          .toISOString();
      if (dateParams.toDate)
        mapped.to = dayjs(dateParams.toDate).utc().endOf("day").toISOString();
    } else if (dateParams.preset) {
      delete mapped.from;
      delete mapped.to;
      mapped.preset = dateParams.preset;
    }

    await exportData(format, mapped);
  };

  return (
    <ExportButton
      label={displayLabel}
      onExport={handleExport}
      loading={loading}
      error={error}
      showDateModal
      formats={["excel", "csv"]}
    />
  );
};

export default ReportsExportButton;
