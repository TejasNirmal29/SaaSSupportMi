import { Card, Upload, Button, List, Typography, Flex, Spin } from "antd";
import { PaperClipOutlined, UploadOutlined } from "@ant-design/icons";
import {
  useGetTicketAttachmentsQuery,
  useAddTicketAttachmentMutation,
} from "@redux/api/ticketApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import Services from "@services/index";

const { Text } = Typography;
const BRAND = "#701a40";

function parseUploadParts(fileUrl) {
  const normalized = String(fileUrl || "").replace(/\\/g, "/");
  const filename = normalized.split("/").pop();
  // Stored as tickets/attachments/<file> — map to uploads type "attachment"
  return { type: "attachment", filename };
}

export default function TicketAttachmentsPanel({ ticketId }) {
  const notify = useNotifier();
  const { data: attachments = [], isLoading } = useGetTicketAttachmentsQuery(
    ticketId,
    { skip: !ticketId },
  );
  const [upload, { isLoading: uploading }] = useAddTicketAttachmentMutation();

  const handleUpload = async ({ file, onSuccess, onError }) => {
    try {
      const formData = new FormData();
      formData.append("attachment", file);
      await upload({ id: ticketId, formData }).unwrap();
      notify("success", { message: "Attachment uploaded" });
      onSuccess?.();
    } catch (err) {
      notify("error", {
        message: "Upload failed",
        description: Helpers.errorHandler(err),
      });
      onError?.(err);
    }
  };

  const download = async (fileUrl, fileName) => {
    try {
      const { type, filename } = parseUploadParts(fileUrl);
      if (!filename) throw new Error("Missing filename");
      const blob = await Services.downloadFile({ type, filename });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName || filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback: open relative upload path if download endpoint fails
      const filename = String(fileUrl || "").replace(/\\/g, "/").split("/").pop();
      if (filename) {
        window.open(`/api/v1/uploads/attachment/${filename}`, "_blank");
      } else {
        notify("error", { message: "Download failed" });
      }
    }
  };

  return (
    <Card
      size="small"
      bordered={false}
      style={{ borderRadius: 14, boxShadow: "0 2px 12px rgba(0,0,0,0.06)" }}
      title={
        <Flex align="center" gap={8}>
          <PaperClipOutlined style={{ color: BRAND }} />
          <Text style={{ fontSize: 13, fontWeight: 600 }}>
            Attachments ({attachments.length})
          </Text>
        </Flex>
      }
      extra={
        <Upload customRequest={handleUpload} showUploadList={false} maxCount={1}>
          <Button
            size="small"
            icon={<UploadOutlined />}
            loading={uploading}
            style={{ color: BRAND, borderColor: `${BRAND}40` }}
          >
            Upload
          </Button>
        </Upload>
      }
    >
      {isLoading ? (
        <Flex justify="center" style={{ padding: 16 }}>
          <Spin />
        </Flex>
      ) : attachments.length === 0 ? (
        <Text type="secondary" italic>
          No attachments yet.
        </Text>
      ) : (
        <List
          size="small"
          dataSource={attachments}
          renderItem={(item) => (
            <List.Item
              actions={[
                <Button
                  key="dl"
                  type="link"
                  size="small"
                  onClick={() => download(item.fileUrl, item.fileName)}
                >
                  Download
                </Button>,
              ]}
            >
              <Text>{item.fileName}</Text>
            </List.Item>
          )}
        />
      )}
    </Card>
  );
}
