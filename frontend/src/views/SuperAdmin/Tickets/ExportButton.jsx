import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";
import { dateRangeToParams } from "@utils/exportUtils";

/**
 * TicketsExportButton Component
 * Integrates export functionality for tickets
 */
const TicketsExportButton = ({ filters = {} }) => {
  const { exportData, loading, error } = useExportData("/tickets", "Tickets");

  const handleExport = async (format, dateRange) => {
    const dateParams = dateRange ? dateRangeToParams(dateRange) : {};
    await exportData(format, { ...filters, ...dateParams });
  };

  return (
    <ExportButton
      label="Export"
      onExport={handleExport}
      loading={loading}
      error={error}
      showDateModal={true}
    />
  );
};

export default TicketsExportButton;
