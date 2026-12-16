import { useEffect, useState } from "react";
import { Alert, Button, Empty, Form, Radio, Select, Space, Typography } from "antd";
import { useListVendorEligibleTicketsQuery } from "@redux/api/ticketApi";

function InternalTicketSelect({ id, value, onChange }) {
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const { currentData, isFetching, isError, refetch } = useListVendorEligibleTicketsQuery({ search: term, page, limit: 20 });
  const tickets = currentData?.data ?? [];
  const pages = currentData?.meta?.totalPages ?? 0;
  const options = [...tickets];
  if (selected && !options.some(t => t.id === selected.id)) options.unshift(selected);
  return <div>
    <Select id={id} value={value} onChange={ticketId => {
      const ticket = options.find(t => t.id === ticketId);
      setSelected(ticket ?? null); onChange?.(ticketId);
    }} showSearch filterOption={false} onSearch={setSearch} loading={isFetching}
      placeholder="Search by ticket ID or subject" style={{ width: "100%" }}
      options={options.map(t => ({ value: t.id, label: `${t.ticketNo} — ${t.subject}` }))}
      notFoundContent={isFetching ? "Loading…" : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No eligible tickets" />} />
    {isError && <Alert type="error" showIcon message="Could not load internal tickets"
      action={<Button size="small" onClick={refetch}>Retry</Button>} />}
    {pages > 1 && <Space style={{ marginTop: 8 }}>
      <Button size="small" disabled={page <= 1 || isFetching} onClick={() => setPage(p => p - 1)}>Previous</Button>
      <Typography.Text>Page {page} of {pages}</Typography.Text>
      <Button size="small" disabled={page >= pages || isFetching} onClick={() => setPage(p => p + 1)}>Next</Button>
    </Space>}
    {selected && value === selected.id && <div style={{ marginTop: 12, overflowWrap: "anywhere" }}>
      <Typography.Text strong>{selected.subject}</Typography.Text>
      <Typography.Text type="secondary"> · {selected.status.replaceAll("_", " ")}</Typography.Text>
      <Typography.Paragraph style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{selected.description}</Typography.Paragraph>
      <Alert type="info" showIcon message="The ticket subject and description will be shared with the selected vendor." />
    </div>}
  </div>;
}

export default function VendorRequestSource({ source, onChange }) {
  return <>
    <Form.Item label="Request source">
      <Radio.Group value={source} onChange={e => onChange(e.target.value)}>
        <Space direction="vertical">
          <Radio value="new">Create new request</Radio>
          <Radio value="existing">Use existing internal ticket</Radio>
        </Space>
      </Radio.Group>
    </Form.Item>
    {source === "existing" && <Form.Item name="existingTicketId" label="Internal ticket" preserve={false}
      rules={[{ required: true, message: "Select an internal ticket" }]}>
      <InternalTicketSelect />
    </Form.Item>}
  </>;
}
