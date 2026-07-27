/**
 * Download file from blob response
 * @param {Blob} blob - The file blob
 * @param {string} filename - The filename to save as
 */
export const downloadFile = (blob, filename) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "download";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Delay revoke — PDF needs more time than CSV/Excel
  setTimeout(() => window.URL.revokeObjectURL(url), 2000);
};
/**
 * Convert date mode and preset/custom dates to query params
 * @param {Object} dateRange - Date range object from ExportDateModal
 * @param {string} dateRange.mode - "preset" or "custom"
 * @param {string} [dateRange.preset] - Preset name (this_month, last_month, etc.)
 * @param {string} [dateRange.startDate] - Custom start date (YYYY-MM-DD)
 * @param {string} [dateRange.endDate] - Custom end date (YYYY-MM-DD)
 * @returns {Object} Query parameters
 */
export const dateRangeToParams = (dateRange) => {
  if (!dateRange) return { preset: "this_month" };

  if (dateRange.mode === "custom") {
    return {
      fromDate: dateRange.startDate, // ← was "from", now "fromDate"
      toDate: dateRange.endDate, // ← was "to",   now "toDate"
    };
  }

  return {
    preset: dateRange.preset || "this_month",
  };
};
/**
 * Get filename based on resource type and format
 * @param {string} resourceType - e.g., "tickets", "customers", "leaderboard"
 * @param {string} format - "excel", "csv", or "pdf"
 * @returns {string} Filename with timestamp
 */
export const getExportFilename = (resourceType, format) => {
  const timestamp = new Date().toISOString().split("T")[0];
  const ext = format === "excel" ? "xlsx" : format;
  return `${resourceType}_${timestamp}.${ext}`;
};
