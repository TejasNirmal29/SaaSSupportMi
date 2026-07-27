import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";

const AgentsExportButton = ({ filters = {} }) => {
  const { exportData, loading, error } = useExportData("/agents", "Users");

  const handleExport = async (format) => {
    await exportData(format, filters);
  };

  return (
    <ExportButton
      label="Export All"
      onExport={handleExport}
      loading={loading}
      error={error}
    />
  );
};

export default AgentsExportButton;
