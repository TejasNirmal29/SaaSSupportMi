import { useState, useMemo } from "react";
import {
  Card,
  List,
  Input,
  Button,
  Switch,
  Tag,
  Typography,
  Empty,
  Flex,
  Spin,
  Select,
} from "antd";
import { MessageOutlined, LockOutlined } from "@ant-design/icons";
import {
  useGetTicketCommentsQuery,
  useAddTicketCommentMutation,
} from "@redux/api/ticketApi";
import { useListCannedResponsesQuery } from "@redux/api/helpdeskApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { useSelector } from "react-redux";
import { hasPermission, P } from "@helpers/permissions";

const { Text } = Typography;
const { TextArea } = Input;
const BRAND = "#701a40";

export default function TicketCommentsPanel({ ticketId, categoryId }) {
  const notify = useNotifier();
  const user = useSelector((state) => state.auth?.user);
  const currentUserId = user?.id ?? user?.userId;
  const currentUserName = String(
    user?.name ??
      user?.fullName ??
      user?.displayName ??
      user?.display_name ??
      user?.username ??
      "",
  )
    .trim()
    .toLowerCase();
  const canComment = hasPermission(user, P.TICKETS_COMMENT);
  const canAddInternalNote = canComment && hasPermission(user, P.TICKETS_UPDATE);
  const [body, setBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const { data: comments = [], isLoading } = useGetTicketCommentsQuery(
    ticketId,
    { skip: !ticketId },
  );
  const { data: canned = [] } = useListCannedResponsesQuery();
  const [addComment, { isLoading: isSubmitting }] =
    useAddTicketCommentMutation();

  const cannedOptions = useMemo(() => {
    const rows = Array.isArray(canned) ? canned : [];
    const matched = categoryId
      ? rows.filter((c) => !c.categoryId || c.categoryId === categoryId)
      : rows;
    const list = matched.length ? matched : rows;
    return list.map((c) => ({ label: c.title, value: c.id, body: c.body }));
  }, [canned, categoryId]);

  const handleSubmit = async () => {
    const trimmed = body.trim();
    if (trimmed.length < 2) {
      notify("warning", { message: "Comment is too short" });
      return;
    }
    try {
      await addComment({ id: ticketId, body: trimmed, isInternal: canAddInternalNote && isInternal }).unwrap();
      setBody("");
      setIsInternal(false);
      notify("success", { message: "Comment added" });
    } catch (err) {
      notify("error", {
        message: "Failed to add comment",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <Card
      size="small"
      bordered={false}
      style={{
        borderRadius: 14,
        boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
      }}
      title={
        <Flex align="center" gap={8}>
          <MessageOutlined style={{ color: BRAND }} />
          <Text style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>
            Conversation ({comments.length})
          </Text>
        </Flex>
      }
    >
      <Text type="secondary" style={{ display: "block", marginBottom: 12, fontSize: 12 }}>
        Public replies appear on the ticket tracking page. Internal notes stay private.
      </Text>
      {isLoading ? (
        <Flex justify="center" style={{ padding: 24 }}>
          <Spin />
        </Flex>
      ) : comments.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No comments yet"
          style={{ margin: "12px 0 20px" }}
        />
      ) : (
        <List
          size="small"
          dataSource={comments}
          style={{ marginBottom: 16 }}
          renderItem={(item) => {
            const author = item.authorName || item.author?.name || "User";
            const authorName = author.trim().toLowerCase();
            const isMine = Boolean(
              (currentUserId && String(item.authorId) === String(currentUserId)) ||
                (currentUserName && authorName === currentUserName),
            );
            return (
            <List.Item
              style={{
                display: "flex",
                justifyContent: isMine ? "flex-end" : "flex-start",
                padding: "8px 0",
                border: 0,
              }}
            >
              <div
                style={{
                  maxWidth: "78%",
                  padding: 12,
                  borderRadius: isMine ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                  background: item.isInternal ? "#fff8e8" : `${BRAND}0d`,
                  border: `1px solid ${item.isInternal ? "#f3d28a" : `${BRAND}22`}`,
                  overflowWrap: "anywhere",
                }}
              >
                <Flex justify="space-between" align="center" gap={8} wrap="wrap">
                  <Flex align="center" gap={8}>
                    <Text strong style={{ fontSize: 13 }}>
                      {author}
                    </Text>
                    {isMine && <Tag color="blue" style={{ margin: 0 }}>You</Tag>}
                    {item.isInternal ? (
                      <Tag icon={<LockOutlined />} color="orange" style={{ margin: 0 }}>
                        Internal note
                      </Tag>
                    ) : (
                      <Tag color="purple" style={{ margin: 0 }}>
                        Public reply
                      </Tag>
                    )}
                  </Flex>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {new Date(item.createdAt).toLocaleString()}
                  </Text>
                </Flex>
                <Text
                  style={{
                    display: "block",
                    marginTop: 6,
                    color: "#374151",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {item.body}
                </Text>
              </div>
            </List.Item>
            );
          }}
        />
      )}

      {canComment ? (
        <>
          <TextArea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Add a comment…"
            maxLength={2000}
            showCount
          />
          {cannedOptions.length > 0 && (
            <Flex gap={8} wrap="wrap" align="center" style={{ marginTop: 8 }}>
              <Select
                allowClear
                placeholder="Insert canned response"
                style={{ minWidth: 220 }}
                options={cannedOptions}
                onChange={(_, option) => {
                  if (!option?.body) return;
                  setBody((prev) =>
                    prev ? `${prev}\n\n${option.body}` : option.body,
                  );
                }}
              />
              {cannedOptions.slice(0, 4).map((c) => (
                <Button
                  key={c.value}
                  size="small"
                  onClick={() =>
                    setBody((prev) =>
                      prev ? `${prev}\n\n${c.body}` : c.body,
                    )
                  }
                >
                  {c.label}
                </Button>
              ))}
            </Flex>
          )}
          <Flex justify="space-between" align="center" style={{ marginTop: 12 }}>
            {canAddInternalNote && <Flex align="center" gap={8}>
              <Switch
                size="small"
                aria-label="Internal note"
                checked={isInternal}
                onChange={setIsInternal}
              />
              <Text type="secondary" style={{ fontSize: 12 }}>
                Internal note
              </Text>
            </Flex>}
            <Button
              type="primary"
              loading={isSubmitting}
              disabled={!body.trim()}
              onClick={handleSubmit}
              style={{ background: BRAND, borderColor: BRAND }}
            >
              Post comment
            </Button>
          </Flex>
        </>
      ) : (
        <Text type="secondary" style={{ fontSize: 12 }}>
          You do not have permission to comment on tickets.
        </Text>
      )}
    </Card>
  );
}
