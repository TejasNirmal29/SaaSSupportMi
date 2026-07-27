import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";

const CustomersExportButton = ({ filters = {} }) => {
  const { exportData, loading, error } = useExportData(
    "/customers",
    "Customers",
  );

  const handleExport = async (format) => {
    await exportData(format, filters);
  };

  return (
    <ExportButton
      label="Export List"
      onExport={handleExport}
      loading={loading}
      error={error}
    />
  );
};

export default CustomersExportButton;
