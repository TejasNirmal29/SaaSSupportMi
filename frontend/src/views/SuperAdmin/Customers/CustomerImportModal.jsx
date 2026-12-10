import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  Popconfirm,
  Result,
  Select,
  Space,
  Steps,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import {
  DownloadOutlined,
  InboxOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import Services from "@services";
import { message } from "@components/NotificationProvider";
import {
  useImportCustomersMutation,
  usePreviewCustomerImportMutation,
  useValidateCustomerImportMutation,
} from "@redux/api/customerApi";

const fields = [
  ["companyName", "Company Name", true],
  ["city", "City", true],
  ["address", "Office Address", false],
  ["gmapLink", "Google Maps Link", false],
  ["pocName", "Contact Person Name", true],
  ["pocPhone", "Mobile Number", true],
  ["pocEmail", "Email Address", true],
];
const getData = (value) => value?.data?.data ?? value?.data ?? value;
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

export default function CustomerImportModal({ open, onClose }) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState([]);
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [result, setResult] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmPartial, setConfirmPartial] = useState(false);
  const [confirmPossibleDuplicates, setConfirmPossibleDuplicates] = useState(false);
  const [confirmRepeatAsNew, setConfirmRepeatAsNew] = useState(false);
  const [repeatWarning, setRepeatWarning] = useState(false);
  const [previewFile] = usePreviewCustomerImportMutation();
  const [validateImport] = useValidateCustomerImportMutation();
  const [importCustomers] = useImportCustomersMutation();

  const reset = () => {
    setStep(0); setFile(null); setParsed(null); setMapping([]); setRows([]);
    setFilter("all"); setEditing(null); setResult(null); setBusy(false);
    setIdempotencyKey(null);
    setRepeatWarning(false);
    setConfirmPartial(false); setConfirmPossibleDuplicates(false); setConfirmRepeatAsNew(false);
  };

  const download = async (path, filename) => {
    try {
      const blob = await Services.downloadImportFile(path);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = filename; anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      message.error("Could not download the customer template.");
    }
  };

  const upload = async (selectedFile) => {
    setBusy(true);
    setRows([]); setResult(null); setConfirmPartial(false); setConfirmPossibleDuplicates(false);
    setIdempotencyKey(null);
    try {
      const form = new FormData(); form.append("file", selectedFile);
      const response = getData(await previewFile(form).unwrap());
      setFile(selectedFile); setParsed(response);
      setMapping(response.suggestedMapping ?? []);
      if (!response.mappingNeeded) setRows(response.rows ?? []);
      else setRows([]);
      message.success(`${selectedFile.name} is ready to review.`);
    } catch (error) {
      message.error(error?.data?.message ?? error?.message ?? "Could not read this file.");
    } finally { setBusy(false); }
  };

  const buildMappedRows = () => (parsed?.rawRows ?? []).map((row) => {
    const record = { rowNumber: row.rowNumber, parserIssues: row.issues ?? [] };
    mapping.forEach((field, index) => {
      if (field && field !== "ignore") record[field] = row.values?.[index] ?? "";
    });
    return record;
  });

  const review = async () => {
    if (!parsed || !file) return;
    if (parsed.mappingNeeded) {
      const assigned = mapping.filter((field) => field && field !== "ignore");
      const duplicateFields = new Set(assigned).size !== assigned.length;
      const required = fields.filter(([, , isRequired]) => isRequired).map(([key]) => key);
      if (duplicateFields || required.some((field) => !assigned.includes(field))) {
        message.error("Map each required customer field once, or correct the selected columns."); return;
      }
      setBusy(true);
      try {
        const validated = getData(await validateImport({ rows: buildMappedRows() }).unwrap());
        setRows(validated.rows ?? []);
      } catch (error) {
        message.error(error?.data?.message ?? "Could not validate these customer rows.");
        setBusy(false); return;
      }
      setBusy(false);
    }
    setStep(1);
  };

  const revalidate = async (nextRows) => {
    setBusy(true);
    try {
      const payload = nextRows.map((row) => ({
        rowNumber: row.rowNumber,
        ...row.data,
        parserIssues: row.parserIssues ?? [],
      }));
      const validated = getData(await validateImport({ rows: payload }).unwrap());
      setRows(validated.rows ?? []);
      setIdempotencyKey(null);
      setConfirmRepeatAsNew(false); setRepeatWarning(false);
      setConfirmPartial(false); setConfirmPossibleDuplicates(false); setConfirmRepeatAsNew(false);
      return true;
    } catch (error) {
      message.error(error?.data?.message ?? "Could not recheck the edited rows.");
      return false;
    } finally { setBusy(false); }
  };

  const saveEdit = async () => {
    const nextRows = rows.map((row) => row.rowNumber === editing.rowNumber
      ? { ...row, data: editing.data, parserIssues: [] }
      : row);
    if (await revalidate(nextRows)) setEditing(null);
  };

  const removeRow = async (rowNumber) => {
    const nextRows = rows.filter((row) => row.rowNumber !== rowNumber);
    if (!nextRows.length) { setRows([]); return; }
    await revalidate(nextRows);
  };

  const counts = useMemo(() => ({
    total: rows.length,
    invalid: rows.filter((row) => !row.normalized).length,
    duplicates: rows.filter((row) => row.possibleDuplicate).length,
    valid: rows.filter((row) => row.normalized && !row.possibleDuplicate).length,
    importable: rows.filter((row) => row.normalized).length,
  }), [rows]);

  const filteredRows = rows.filter((row) => {
    if (filter === "invalid") return !row.normalized;
    if (filter === "duplicate") return row.possibleDuplicate;
    if (filter === "valid") return row.normalized && !row.possibleDuplicate;
    return true;
  });

  const confirmAndImport = async () => {
    if (!counts.importable) return;
    if (counts.invalid && !confirmPartial) { message.error("Confirm that invalid rows should be skipped."); return; }
    if (counts.duplicates && !confirmPossibleDuplicates) { message.error("Review and confirm possible company-name matches."); return; }
    setBusy(true);
    try {
      const body = {
        rows: rows.map((row) => ({ rowNumber: row.rowNumber, ...row.data, parserIssues: row.parserIssues ?? [] })),
        idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
        confirmPartial,
        confirmPossibleDuplicates,
        confirmRepeatAsNew,
      };
      setIdempotencyKey(body.idempotencyKey);
      setResult(getData(await importCustomers(body).unwrap()));
      setStep(2);
    } catch (error) {
      if (error?.status === 409 && /imported before/i.test(error?.data?.message ?? "")) setRepeatWarning(true);
      message.error(error?.data?.message ?? "Customer import failed. Review the rows and try again.");
    } finally { setBusy(false); }
  };

  const downloadErrorReport = () => {
    const byNumber = new Map((result?.rows ?? []).filter((row) => row.status === "failed").map((row) => [row.rowNumber, row]));
    const problems = rows.flatMap((row) => {
      if (row.normalized && !byNumber.has(row.rowNumber)) return [];
      const errors = byNumber.get(row.rowNumber)?.errors ?? row.errors;
      if (!errors.length) return [];
      const errorText = errors.map((error) => {
        const field = fields.find(([key]) => key === error.field)?.[1] ?? "Row";
        return `${field}: ${error.message}`;
      }).join(" | ");
      return [[row.rowNumber, ...fields.map(([key]) => row.data[key] ?? ""), errorText]];
    });
    if (!problems.length) return;
    const csv = [["Source Row", ...fields.map(([, label]) => label), "Correction Needed"], ...problems]
      .map((line) => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}\r\n`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "supportmi-customer-import-errors.csv"; anchor.click();
    URL.revokeObjectURL(url);
  };

  const columns = [
    { title: "Company Name", dataIndex: ["data", "companyName"], width: 190, fixed: "left" },
    { title: "City", dataIndex: ["data", "city"], width: 120 },
    { title: "Office Address", dataIndex: ["data", "address"], width: 210, ellipsis: true },
    { title: "Google Maps Link", dataIndex: ["data", "gmapLink"], width: 190, ellipsis: true },
    { title: "Primary Contact", dataIndex: ["data", "pocName"], width: 160 },
    { title: "Mobile", dataIndex: ["data", "pocPhone"], width: 130 },
    { title: "Email", dataIndex: ["data", "pocEmail"], width: 210 },
    { title: "Status", width: 150, render: (_, row) => row.possibleDuplicate
      ? <Tooltip title="The exact company name appears more than once or already exists in this organization. No existing customer will be changed."><Tag color="gold">Possible match</Tag></Tooltip>
      : row.normalized ? <Tag color="green">Valid</Tag> : <Tooltip title={row.errors.map((error) => error.message).join("; ")}><Tag color="red">Invalid ({row.errors.length})</Tag></Tooltip> },
    { title: "Actions", fixed: "right", width: 132, render: (_, row) => (
      <Space><Button size="small" onClick={() => setEditing({ rowNumber: row.rowNumber, data: { ...row.data } })}>Edit</Button><Popconfirm title="Remove this row from this import?" onConfirm={() => removeRow(row.rowNumber)}><Button size="small" danger>Remove</Button></Popconfirm></Space>
    ) },
  ];

  return (
    <Modal
      title="Import Customers"
      open={open}
      width="min(1120px, calc(100vw - 24px))"
      footer={null}
      destroyOnClose
      onCancel={() => { reset(); onClose(); }}
    >
      <Steps current={step} size="small" style={{ marginBottom: 24 }} items={[
        { title: "Upload file" }, { title: "Review customers" }, { title: "Results" },
      ]} />
      {step === 0 && <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        <Typography.Paragraph>
          Upload up to 100 customers in a CSV or Excel file (maximum 3 MB). Company, city, contact name, Indian mobile and email are required. Address and Google Maps link are optional.
        </Typography.Paragraph>
        <Space wrap>
          <Button icon={<DownloadOutlined />} onClick={() => download("/customers/import/template.xlsx", "supportmi-customers-template.xlsx")}>Download Excel template</Button>
          <Button onClick={() => download("/customers/import/template.csv", "supportmi-customers-template.csv")}>Blank CSV template</Button>
          <Button onClick={() => download("/customers/import/example.csv", "supportmi-customers-example.csv")}>Example CSV</Button>
        </Space>
        <Upload.Dragger
          accept=".csv,.xlsx"
          maxCount={1}
          showUploadList={false}
          beforeUpload={(selectedFile) => { void upload(selectedFile); return false; }}
          disabled={busy}
        >
          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
          <p>Drop a customer file here, or click to browse</p>
          <p className="ant-upload-hint">CSV or XLSX · up to 3 MB · 100 customer rows</p>
        </Upload.Dragger>
        {file && <Alert
          showIcon type="success" message={file.name}
          description={<Space wrap><span>You can replace this file or remove it.</span><Button size="small" onClick={() => { setFile(null); setParsed(null); setRows([]); setMapping([]); setIdempotencyKey(null); }}>Remove file</Button></Space>}
        />}
        {parsed?.warnings?.map((warning) => <Alert key={warning} type="warning" showIcon message={warning} />)}
        {parsed?.mappingNeeded && <>
          <Alert type="info" showIcon message="Match your file columns to customer details. Choose Do not import for unrelated columns." />
          <Space direction="vertical" style={{ width: "100%" }}>
            {parsed.headers.map((header, index) => <Space key={`${header}-${index}`} wrap style={{ width: "100%" }}>
              <Typography.Text style={{ width: 220 }}>{header || `Column ${index + 1}`}</Typography.Text>
              <span>→</span>
              <Select
                style={{ width: 260 }}
                value={mapping[index] ?? "ignore"}
                onChange={(value) => setMapping((current) => current.map((item, i) => i === index ? value : item))}
                options={[{ value: "ignore", label: "Do not import" }, ...fields.map(([value, label]) => ({ value, label }))]}
              />
            </Space>)}
          </Space>
        </>}
        <Button type="primary" icon={<UploadOutlined />} loading={busy} disabled={!parsed} onClick={review}>Continue to review</Button>
      </Space>}

      {step === 1 && <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {repeatWarning && <Alert type="warning" showIcon message="These customer details were imported before." description="Confirm only if you intend to create another separate set of customers." />}
        <Space wrap>
          <Tag>Total rows: {counts.total}</Tag><Tag color="green">Valid: {counts.valid}</Tag>
          <Tag color="red">Invalid: {counts.invalid}</Tag><Tag color="gold">Possible matches: {counts.duplicates}</Tag>
          <Select value={filter} onChange={setFilter} style={{ width: 170 }} options={[
            { value: "all", label: "All rows" }, { value: "valid", label: "Valid" },
            { value: "invalid", label: "Invalid" }, { value: "duplicate", label: "Possible matches" },
          ]} />
        </Space>
        {counts.invalid > 0 && <Checkbox checked={confirmPartial} onChange={(event) => setConfirmPartial(event.target.checked)}>Import valid rows and skip {counts.invalid} invalid row{counts.invalid === 1 ? "" : "s"}.</Checkbox>}
        {counts.duplicates > 0 && <Checkbox checked={confirmPossibleDuplicates} onChange={(event) => setConfirmPossibleDuplicates(event.target.checked)}>Import possible matches as separate customers; do not change existing records.</Checkbox>}
        {repeatWarning && <Checkbox checked={confirmRepeatAsNew} onChange={(event) => setConfirmRepeatAsNew(event.target.checked)}>Create a separate set anyway</Checkbox>}
        <Alert type="info" showIcon message={`Confirming will create ${counts.importable} new customer record${counts.importable === 1 ? "" : "s"} with their primary contact details. Existing customers will not be changed.`} />
        <Table
          size="small" rowKey="rowNumber" columns={columns} dataSource={filteredRows}
          pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 25, 50] }}
          scroll={{ x: 1300 }}
        />
        <Space wrap>
          <Button onClick={() => setStep(0)}>Back</Button>
          <Button disabled={!counts.importable || busy || (counts.invalid > 0 && !confirmPartial) || (counts.duplicates > 0 && !confirmPossibleDuplicates)} type="primary" loading={busy} onClick={confirmAndImport}>
            Confirm import {counts.importable} customer{counts.importable === 1 ? "" : "s"}
          </Button>
        </Space>
      </Space>}

      {step === 2 && <Result
        status={result?.failed || result?.invalid ? "warning" : "success"}
        title="Customer import finished"
        subTitle={result?.replayed ? "This request was already processed; the previous result is shown." : "Customer companies and their primary contact details were processed together."}
        extra={<Space wrap>
          {(result?.invalid || result?.failed) > 0 && <Button onClick={downloadErrorReport}>Download correction report</Button>}
          <Button type="primary" onClick={() => { reset(); onClose(); }}>Done</Button>
        </Space>}
      >
        <Space wrap>
          <Tag>Total processed: {result?.processed ?? 0}</Tag>
          <Tag color="green">Customers created: {result?.imported ?? 0}</Tag>
          <Tag color="green">Primary contact details saved: {result?.contactsCreated ?? 0}</Tag>
          <Tag color="gold">Possible matches reviewed: {result?.possibleDuplicates ?? 0}</Tag>
          <Tag color="red">Invalid rows: {result?.invalid ?? 0}</Tag>
          <Tag color="red">Failed rows: {result?.failed ?? 0}</Tag>
        </Space>
      </Result>}

      {editing && <Modal
        title={`Edit customer row ${editing.rowNumber}`}
        open
        onCancel={() => setEditing(null)}
        onOk={saveEdit}
        confirmLoading={busy}
        width="min(700px, calc(100vw - 24px))"
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          {fields.map(([field, label, required]) => <Input.TextArea
            key={field}
            autoSize={field === "address" ? { minRows: 2, maxRows: 4 } : { minRows: 1, maxRows: 2 }}
            placeholder={`${label}${required ? " (required)" : " (optional)"}`}
            value={editing.data[field] ?? ""}
            onChange={(event) => setEditing((current) => ({ ...current, data: { ...current.data, [field]: event.target.value } }))}
          />)}
        </Space>
      </Modal>}
    </Modal>
  );
}
