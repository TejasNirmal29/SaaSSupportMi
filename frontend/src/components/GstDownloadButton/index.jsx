import { useState } from "react";
import { Button, Tooltip, Typography } from "antd";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { FilePdfOutlined, PictureOutlined } from "@ant-design/icons";
import Services from "@services/index";

const { Text } = Typography;
const PRIMARY_COLOR = "#701a40";

/**
 * @param {string} storedPath - The full path or URL from the database
 * @param {function} notify - Notification hook instance
 */
const GstDownloadButton = ({ storedPath, type = "gst", notify }) => {
  const [loading, setLoading] = useState(false);

  const filename = storedPath?.replace(/\\/g, "/").split("/").pop() || null;
  const isPdf = filename?.toLowerCase().endsWith(".pdf");

  const notifyHook = useNotifier();

  if (!filename) {
    return (
      <Text type="secondary" style={{ fontSize: 12 }}>
        —
      </Text>
    );
  }

  const handleAction = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    setLoading(true);
    try {
      const blob = await Services.downloadFile({
        type,
        filename,
      });

      const blobUrl = URL.createObjectURL(blob);

      if (isPdf) {
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        window.open(blobUrl, "_blank", "noopener,noreferrer");
      }

      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } catch (_error) {
      const payload = {
        message: "Document Access Failed",
        description: "Unable to retrieve the document at this time.",
      };

      const n = notify ?? notifyHook;
      n("error", {
        message: payload.message,
        description: payload.description ?? Helpers.errorHandler(_error),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Tooltip title={isPdf ? "Download PDF" : "View Image"}>
      <Button
        size="small"
        type="default"
        loading={loading}
        onClick={handleAction}
        style={{
          display: "flex",
          alignItems: "center",
          borderRadius: "6px",
          borderColor: `${PRIMARY_COLOR}30`,
          color: PRIMARY_COLOR,
          fontSize: "12px",
          padding: "0 8px",
        }}
        icon={isPdf ? <FilePdfOutlined /> : <PictureOutlined />}
      >
        {isPdf ? "PDF" : "IMG"}
      </Button>
    </Tooltip>
  );
};

export default GstDownloadButton;
