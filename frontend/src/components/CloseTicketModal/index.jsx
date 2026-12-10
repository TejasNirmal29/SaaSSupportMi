// src/components/CloseTicketModal.jsx
// Shared by Admin + Employee — isAdmin prop controls label & button color
import { useState } from "react";
import {
  Modal,
  Form,
  Input,
  Typography,
  Divider,
  Upload,
  Flex,
  Tag,
} from "antd";
import {
  CheckCircleOutlined,
  SolutionOutlined,
  InboxOutlined,
  FileImageOutlined,
} from "@ant-design/icons";
import { useCloseTicketMutation } from "@redux/api/ticketApi";
import { useNotifier } from "@components/NotificationProvider";
import { message } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

const { Text } = Typography;
const BRAND = "#701a40";
const SUCCESS = "#3B6D11";
const MAX_FILES = 5;

export default function CloseTicketModal({ ticket, onClose, isAdmin = false }) {
  const notify = useNotifier();
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState([]);

  const [closeTicket, { isLoading }] = useCloseTicketMutation();

  const onFinish = async (values) => {
    try {
      const resolution = [values.callOutcome?.trim(), values.workNotes?.trim()]
        .filter(Boolean)
        .join("\n\n");

      const formData = new FormData();
      formData.append("resolution", resolution);
      if (values.note) formData.append("note", values.note);
      // Backend: proofPhotoUrls[] — multer picks these up as "proofPhotos"
      fileList.forEach(
        (f) =>
          f.originFileObj && formData.append("proofPhotos", f.originFileObj),
      );

      await closeTicket({ id: ticket.id, body: formData }).unwrap();
      notify("success", { message: "Ticket closed successfully" });
      onClose();
    } catch (err) {
      notify("error", {
        message: "Closure failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const uploadProps = {
    multiple: true,
    accept: "image/jpeg,image/png",
    fileList,
    showUploadList: false,
    beforeUpload: (file) => {
      if (fileList.length >= MAX_FILES) {
        notify("warning", { message: `Max ${MAX_FILES} images` });
        return Upload.LIST_IGNORE;
      }
      if (!["image/jpeg", "image/png"].includes(file.type)) {
        notify("error", { message: "JPG / PNG only" });
        return Upload.LIST_IGNORE;
      }
      if (file.size > 10 * 1024 * 1024) {
        message.error("Each image must be <= 10 MB");
        return Upload.LIST_IGNORE;
      }
      setFileList((p) => [
        ...p,
        { uid: file.uid, originFileObj: file, name: file.name, status: "done" },
      ]);
      return false;
    },
    onRemove: (file) => setFileList((p) => p.filter((f) => f.uid !== file.uid)),
  };

  return (
    <Modal
      open
      centered
      width={540}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isAdmin ? "Force Close" : "Submit & Close"}
      cancelText="Cancel"
      confirmLoading={isLoading}
      okButtonProps={{
        style: {
          background: isAdmin ? "#cf1322" : SUCCESS,
          borderColor: isAdmin ? "#cf1322" : SUCCESS,
          height: 38,
          borderRadius: 8,
          fontWeight: 600,
        },
      }}
      cancelButtonProps={{ style: { height: 38, borderRadius: 8 } }}
      title={
        <Flex align="center" gap={12} style={{ padding: "4px 0" }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: isAdmin ? "#fff1f0" : "#f6ffed",
              border: `1.5px solid ${isAdmin ? "#ffa39e" : "#b7eb8f"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CheckCircleOutlined
              style={{ color: isAdmin ? "#cf1322" : SUCCESS, fontSize: 18 }}
            />
          </div>
          <Flex vertical gap={1}>
            <Text strong style={{ fontSize: 15 }}>
              {isAdmin ? "Force Close Ticket" : "Submit Resolution"}
            </Text>
            <Flex align="center" gap={6}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {ticket?.ticketNo}
              </Text>
              {isAdmin && (
                <Tag
                  color="red"
                  style={{
                    fontSize: 10,
                    borderRadius: 10,
                    margin: 0,
                    lineHeight: "16px",
                    padding: "0 6px",
                  }}
                >
                  Admin Override
                </Tag>
              )}
            </Flex>
          </Flex>
        </Flex>
      }
    >
      <Divider style={{ margin: "12px 0 20px" }} />

      <Form form={form} layout="vertical" onFinish={onFinish}>
        <Form.Item
          name="callOutcome"
          label={
            <Text strong style={{ fontSize: 13 }}>
              Visit Outcome
            </Text>
          }
          rules={[
            { required: true, message: "Required" },
            { min: 5 },
            { max: 100 },
          ]}
        >
          <Input
            prefix={<SolutionOutlined style={{ color: "#bfbfbf" }} />}
            placeholder="e.g. Issue resolved, Part replaced, Need follow-up visit"
            showCount
            maxLength={100}
            style={{ borderRadius: 8 }}
          />
        </Form.Item>

        <Form.Item
          name="workNotes"
          label={
            <Text strong style={{ fontSize: 13 }}>
              Work Performed
            </Text>
          }
          rules={[
            { required: true, message: "Required" },
            { min: 5 },
            { max: 500 },
          ]}
        >
          <Input.TextArea
            rows={3}
            placeholder="Describe the work completed by the agent..."
            showCount
            maxLength={500}
            style={{ borderRadius: 8 }}
          />
        </Form.Item>

        <Form.Item
          name="note"
          label={
            <Text strong style={{ fontSize: 13 }}>
              Final Closing Note{" "}
              <Text type="secondary" style={{ fontWeight: 400, fontSize: 12 }}>
                (optional)
              </Text>
            </Text>
          }
        >
          <Input
            placeholder="Optional final note before closing the ticket"
            style={{ borderRadius: 8 }}
          />
        </Form.Item>

        {/* Proof photos: required for tech, optional for admin */}
        <Form.Item
          label={
            <Flex align="center" gap={8}>
              <FileImageOutlined style={{ color: BRAND }} />
              <Text strong style={{ fontSize: 13 }}>
                Proof Photos{!isAdmin && <Text type="danger"> *</Text>}
              </Text>
              <Text type="secondary" style={{ fontSize: 11 }}>
                ({fileList.length}/{MAX_FILES}){" "}
                {isAdmin ? "· optional" : "· required"}
              </Text>
            </Flex>
          }
          rules={
            !isAdmin
              ? [
                  {
                    validator: () =>
                      fileList.length > 0
                        ? Promise.resolve()
                        : Promise.reject("At least 1 photo required"),
                  },
                ]
              : []
          }
        >
          {fileList.length < MAX_FILES && (
            <Upload.Dragger
              {...uploadProps}
              style={{ borderRadius: 10, borderColor: `${BRAND}55` }}
            >
              <InboxOutlined style={{ color: BRAND, fontSize: 28 }} />
              <p
                style={{
                  margin: "6px 0 2px",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "#374151",
                }}
              >
                Click or drag to upload
              </p>
              <p style={{ margin: 0, fontSize: 11, color: "#9ca3af" }}>
                JPG / PNG · max {MAX_FILES} photos
              </p>
            </Upload.Dragger>
          )}
          {fileList.length > 0 && (
            <Flex gap={8} wrap="wrap" style={{ marginTop: 10 }}>
              {fileList.map((f) => (
                <div key={f.uid} style={{ position: "relative" }}>
                  <img
                    src={URL.createObjectURL(f.originFileObj ?? f)}
                    alt={f.name}
                    style={{
                      width: 72,
                      height: 72,
                      objectFit: "cover",
                      borderRadius: 8,
                      border: "1.5px solid #f0f0f0",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFileList((p) => p.filter((x) => x.uid !== f.uid))
                    }
                    style={{
                      position: "absolute",
                      top: -6,
                      right: -6,
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      background: "#ff4d4f",
                      border: "none",
                      color: "#fff",
                      fontSize: 11,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </Flex>
          )}
        </Form.Item>
      </Form>
    </Modal>
  );
}
