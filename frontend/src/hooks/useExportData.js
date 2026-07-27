import { useState } from "react";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import https from "@services/https"; // ← use your axios instance
import { downloadFile, getExportFilename } from "@utils/exportUtils";

/**
 * Custom hook for handling module exports
 * @param {string} endpoint - API endpoint base (e.g., "/tickets", "/customers")
 * @param {string} resourceName - Resource name for filename (e.g., "tickets", "customers")
 */
export const useExportData = (endpoint, resourceName, buildUrl) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const notify = useNotifier();

  const exportData = async (format, filters = {}) => {
    try {
      setLoading(true);
      setError(null);

      const filteredParams = Object.fromEntries(
        Object.entries(filters || {}).filter(([, v]) => v != null),
      );

      const mimeTypes = {
        csv: "text/csv",
        excel:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        pdf: "application/pdf",
      };

      const url = buildUrl ? buildUrl(format) : `${endpoint}/export/${format}`;

      const response = await https.get(url, {
        params: {
          ...filteredParams,
          _t: Date.now(),
        },
        responseType: "blob",
        headers: {
          Accept: mimeTypes[format] || "application/octet-stream",
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
      });

      // response IS the blob directly (returned by parseBody)
      const blob =
        response instanceof Blob
          ? response
          : response?.data instanceof Blob
            ? response.data
            : new Blob([response?.data ?? response], {
                type: mimeTypes[format],
              });

      if (blob.size === 0) {
        throw new Error("Export returned empty file — check backend response");
      }

      const filename = getExportFilename(resourceName, format);
      downloadFile(blob, filename);
      notify("success", {
        message: `${resourceName} exported as ${format.toUpperCase()}`,
      });
      return true;
    } catch (err) {
      const errorMsg =
        err?.messages?.[0] ||
        err?.message ||
        `Failed to export ${resourceName}`;
      setError(errorMsg);
      notify("error", {
        message: `Export Failed`,
        description: Helpers.errorHandler(err) || errorMsg,
      });
      console.error("Export error:", err);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const reset = () => setError(null);

  return { exportData, loading, error, reset };
};
