import { useState } from "react";
import { Alert, Button, Checkbox, Input, Modal, Popconfirm, Result, Select, Space, Steps, Table, Tag, Typography, Upload } from "antd";
import { DownloadOutlined, InboxOutlined, UploadOutlined } from "@ant-design/icons";
import { message } from "@components/NotificationProvider";
import Services from "@services";
import { usePreviewVendorImportMutation, useValidateVendorImportMutation, useImportVendorsMutation } from "@redux/api/vendorApi";

const fields = [
  ["code", "Vendor Code", true], ["name", "Vendor Name", true],
  ["contactPerson", "Contact Person", true], ["email", "Primary Email", true],
  ["additionalEmails", "Additional Emails"], ["phone", "Phone"],
  ["serviceCategories", "Service Categories"], ["address", "Address"],
  ["remarks", "Remarks"], ["isActive", "Active"],
];
const unwrap = response => response?.data?.data ?? response?.data ?? response;
const errorMessage = error => error?.data?.message ?? error?.message ?? "The request failed. Please try again.";

export default function VendorImportModal({ open, onClose }) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState([]);
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [result, setResult] = useState(null);
  const [partial, setPartial] = useState(false);
  const [key, setKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview] = usePreviewVendorImportMutation();
  const [validate] = useValidateVendorImportMutation();
  const [commit] = useImportVendorsMutation();

  const close = () => {
    if (busy) return;
    setStep(0); setFile(null); setParsed(null); setMapping([]); setRows([]);
    setEditing(null); setResult(null); setPartial(false); setKey(null); onClose();
  };
  const download = async (path, filename) => {
    try {
      const blob = await Services.downloadImportFile(path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    } catch (error) { message.error(errorMessage(error)); }
  };
  const upload = async selected => {
    setBusy(true); setParsed(null); setRows([]); setKey(null); setPartial(false);
    try {
      const body = new FormData(); body.append("file", selected);
      const data = unwrap(await preview(body).unwrap());
      setFile(selected); setParsed(data); setMapping(data.suggestedMapping ?? []);
    } catch (error) { setFile(null); message.error(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const review = async () => {
    if (!parsed) return;
    const assigned = mapping.filter(f => f !== "ignore");
    if (new Set(assigned).size !== assigned.length || fields.some(([f, , required]) => required && !assigned.includes(f))) {
      message.error("Map each required field once."); return;
    }
    const inputs = parsed.rawRows.map(row => {
      const data = { rowNumber: row.rowNumber, parserIssues: row.issues ?? [] };
      mapping.forEach((field, i) => { if (field !== "ignore") data[field] = row.values[i] ?? ""; });
      return data;
    });
    if (!inputs.length) { message.error("The file has no vendor rows."); return; }
    setBusy(true);
    try {
      setRows(unwrap(await validate({ rows: inputs }).unwrap()).rows ?? []);
      setKey(null); setPartial(false); setStep(1);
    } catch (error) { message.error(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const payloadRow = row => ({ rowNumber: row.rowNumber, ...row.data, parserIssues: row.parserIssues ?? [] });
  const revalidate = async next => {
    setBusy(true);
    try {
      if (!next.length) { setRows([]); setEditing(null); return; }
      const data = unwrap(await validate({ rows: next.map(payloadRow) }).unwrap());
      setRows(data.rows ?? []); setEditing(null); setKey(null); setPartial(false);
    } catch (error) { message.error(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    const requestKey = key ?? crypto.randomUUID();
    setKey(requestKey); setBusy(true);
    try {
      setResult(unwrap(await commit({ rows: rows.map(payloadRow), idempotencyKey: requestKey, confirmPartial: partial }).unwrap()));
      setStep(2);
    } catch (error) { message.error(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const invalid = rows.filter(r => r.status === "invalid").length;
  const duplicates = rows.filter(r => r.status === "duplicate").length;
  const valid = rows.length - invalid - duplicates;
  const columns = [
    { title: "Row", dataIndex: "rowNumber", width: 65 },
    ...fields.slice(0, 4).map(([field, label]) => ({ title: label, dataIndex: ["data", field], width: 170 })),
    { title: "Status", width: 160, render: (_, row) => <Space direction="vertical" size={2}>
      <Tag color={row.status === "valid" ? "green" : row.status === "duplicate" ? "gold" : "red"}>{row.status}</Tag>
      <Typography.Text type="secondary">{[...row.errors.map(e => e.message), ...row.warnings].join(" · ")}</Typography.Text>
    </Space> },
    { title: "Actions", width: 140, render: (_, row) => <Space>
      <Button size="small" onClick={() => setEditing({ ...row, data: { ...row.data } })}>Edit</Button>
      <Popconfirm title="Remove this row?" onConfirm={() => revalidate(rows.filter(r => r.rowNumber !== row.rowNumber))}>
        <Button size="small" danger>Remove</Button>
      </Popconfirm>
    </Space> },
  ];
  return <Modal title="Import Vendors" open={open} width="min(1100px, calc(100vw - 24px))"
    footer={null} destroyOnClose onCancel={close} closable={!busy} maskClosable={!busy}>
    <Steps current={step} size="small" style={{ marginBottom: 24 }} items={[
      { title: "Upload file" }, { title: "Review vendors" }, { title: "Results" },
    ]} />
    {step === 0 && <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Typography.Text>Upload up to 100 vendors in a CSV or XLSX file, maximum 3 MB. Separate additional emails and service categories with semicolons. Active defaults to true.</Typography.Text>
      <Space wrap>
        <Button icon={<DownloadOutlined />} onClick={() => download("/vendors/import/template.xlsx", "vendors-template.xlsx")}>Excel template</Button>
        <Button onClick={() => download("/vendors/import/template.csv", "vendors-template.csv")}>CSV template</Button>
        <Button onClick={() => download("/vendors/import/example.csv", "vendors-example.csv")}>Example CSV</Button>
      </Space>
      <Upload.Dragger accept=".csv,.xlsx" maxCount={1} showUploadList={false} disabled={busy}
        beforeUpload={selected => { void upload(selected); return false; }}>
        <p className="ant-upload-drag-icon"><InboxOutlined /></p>
        <p>Drop a vendor file here, or click to browse</p>
        <p className="ant-upload-hint">CSV or XLSX · maximum 3 MB · 100 rows</p>
      </Upload.Dragger>
      {file && parsed && <Alert type="success" showIcon message={file.name} />}
      {parsed?.warnings?.map(w => <Alert key={w} type="warning" showIcon message={w} />)}
      {parsed?.mappingNeeded && <>
        <Alert type="info" showIcon message="Match columns to vendor fields. Required fields must be mapped once." />
        {parsed.headers.map((header, i) => <Space key={i} wrap>
          <Typography.Text style={{ width: 180 }}>{header || `Column ${i + 1}`}</Typography.Text>
          <Select style={{ width: 220 }} value={mapping[i] ?? "ignore"}
            onChange={value => setMapping(current => current.map((f, j) => j === i ? value : f))}
            options={[{ value: "ignore", label: "Do not import" }, ...fields.map(([value, label, required]) => ({ value, label: label + (required ? " *" : "") }))]} />
        </Space>)}
      </>}
      <Button type="primary" icon={<UploadOutlined />} disabled={!parsed || busy} loading={busy} onClick={review}>Continue to review</Button>
    </Space>}
    {step === 1 && <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Space wrap><Tag>Total: {rows.length}</Tag><Tag color="green">Valid: {valid}</Tag>
        <Tag color="red">Invalid: {invalid}</Tag><Tag color="gold">Duplicates: {duplicates}</Tag></Space>
      <Alert type="info" showIcon message="Existing vendor codes and repeated codes in this file will be skipped. Existing vendors are never changed." />
      {invalid > 0 && <Checkbox checked={partial} onChange={e => { setPartial(e.target.checked); setKey(null); }}>
        Skip invalid rows and import valid vendors.
      </Checkbox>}
      <Table rowKey="rowNumber" size="small" columns={columns} dataSource={rows}
        pagination={{ pageSize: 10 }} scroll={{ x: 1050 }} />
      <Space wrap>
        <Button disabled={busy} onClick={() => { setStep(0); setKey(null); }}>Back</Button>
        <Button type="primary" loading={busy} disabled={!valid || (invalid > 0 && !partial)} onClick={finish}>Confirm import {valid} vendors</Button>
      </Space>
    </Space>}
    {step === 2 && <Result status={result?.failed ? "warning" : "success"} title="Vendor import finished"
      subTitle={result?.replayed ? "The previous result was returned for this request." : "Import results are shown below."}
      extra={<Button type="primary" onClick={close}>Done</Button>}>
      <Space wrap><Tag>Processed: {result?.processed}</Tag><Tag color="green">Created: {result?.imported}</Tag>
        <Tag color="gold">Skipped: {result?.skipped}</Tag><Tag color="red">Failed: {result?.failed}</Tag></Space>
      {result?.rows?.some(r => r.status !== "created") && <Table size="small" rowKey="rowNumber"
        dataSource={result.rows.filter(r => r.status !== "created")} pagination={{ pageSize: 10 }}
        columns={[{ title: "Row", dataIndex: "rowNumber" }, { title: "Status", dataIndex: "status" }, { title: "Details", dataIndex: "message" }]} />}
    </Result>}
    {editing && <Modal title={`Edit vendor row ${editing.rowNumber}`} open confirmLoading={busy}
      onCancel={() => setEditing(null)} onOk={() => revalidate(rows.map(row =>
        row.rowNumber === editing.rowNumber ? { ...editing, parserIssues: [] } : row))}>
      <Space direction="vertical" style={{ width: "100%" }}>
        {fields.map(([field, label, required]) => <label key={field}>
          <Typography.Text>{label}{required ? " *" : ""}</Typography.Text>
          <Input value={editing.data[field] ?? ""} onChange={e => setEditing(current => ({
            ...current, data: { ...current.data, [field]: e.target.value },
          }))} />
        </label>)}
      </Space>
    </Modal>}
  </Modal>;
}
