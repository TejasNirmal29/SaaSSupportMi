import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Form,
  Input,
  Modal,
  Select,
  Switch,
  Tag,
} from "antd";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import ListPageLayout from "@components/ui/ListPageLayout";
import DataTable from "@components/DataTable";
import EmptyState from "@components/ui/EmptyState";
import RowActions from "@components/ui/RowActions";
import Services from "@services";
import https from "@services/https";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { useListPageState } from "@hooks/useListPageState";
import Constants from "@constants";
import { hasPermission, P } from "@helpers/permissions";
import { useSelector } from "react-redux";
import { useSearchAction } from "@hooks/useSearchAction";

export default function DepartmentsPage() {
  const notify = useNotifier();
  const user = useSelector((state) => state.auth.user);
  const canWrite = hasPermission(user, P.DEPARTMENTS_WRITE);
  const {
    page,
    limit,
    search,
    debouncedSearch,
    onSearchChange,
    onTableChange,
  } = useListPageState();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [userOptions, setUserOptions] = useState([]);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await Services.listDepartments({
        page,
        limit,
        ...(debouncedSearch && { search: debouncedSearch }),
      });
      setRows(res?.data?.data ?? []);
      setMeta(res?.data?.meta ?? null);
    } catch (err) {
      setError(err);
      notify("error", {
        message: "Failed to load departments",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setLoading(false);
    }
  }, [notify, page, limit, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!modalOpen) return;
    https
      .get("/agents/options")
      .then((res) => {
        const raw = res?.data;
        const list = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.data)
            ? raw.data
            : Array.isArray(res)
              ? res
              : [];
        setUserOptions(
          list.map((u) => ({
            value: u.id,
            label: u.name || u.fullName,
          })),
        );
      })
      .catch(() => setUserOptions([]));
  }, [modalOpen]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ isActive: true });
    setModalOpen(true);
  };
  useSearchAction("add", canWrite, openCreate);

  const openEdit = (row) => {
    setEditing(row);
    form.setFieldsValue({
      name: row.name,
      code: row.code ?? "",
      email: row.email ?? "",
      managerId: row.managerId ?? row.manager?.id ?? undefined,
      isActive: row.isActive !== false,
    });
    setModalOpen(true);
  };

  const onSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload = {
        name: values.name.trim(),
        code: values.code?.trim() || undefined,
        email: values.email?.trim() || undefined,
        managerId: values.managerId || null,
      };
      if (editing) {
        await Services.updateDepartment(editing.id, {
          ...payload,
          isActive: values.isActive,
        });
        notify("success", { message: "Department updated" });
      } else {
        await Services.createDepartment(payload);
        notify("success", { message: "Department created" });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      if (err?.errorFields) return;
      notify("error", {
        message: editing ? "Update failed" : "Create failed",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (row) => {
    const memberCount = row._count?.users ?? 0;
    const ticketCount = row._count?.tickets ?? 0;
    Modal.confirm({
      title: `Delete “${row.name}”?`,
      content: (
        <div>
          <p style={{ marginBottom: 8 }}>
            Are you sure you want to delete this department?
          </p>
          {(memberCount > 0 || ticketCount > 0) && (
            <p style={{ margin: 0, opacity: 0.75 }}>
              Currently linked: {memberCount} member
              {memberCount === 1 ? "" : "s"}, {ticketCount} ticket
              {ticketCount === 1 ? "" : "s"}.
            </p>
          )}
        </div>
      ),
      okText: "Delete department",
      okType: "danger",
      onOk: async () => {
        try {
          await Services.deleteDepartment(row.id);
          notify("success", { message: "Department deleted" });
          load();
        } catch (err) {
          notify("error", {
            message: "Delete failed",
            description: Helpers.errorHandler(err),
          });
        }
      },
    });
  };

  const columns = useMemo(
    () => [
      {
        title: "Name",
        dataIndex: "name",
        key: "name",
        render: (name, row) => (
          <div>
            <div style={{ fontWeight: 600 }}>{name}</div>
            {row.email ? (
              <div style={{ fontSize: 12, opacity: 0.65 }}>{row.email}</div>
            ) : null}
          </div>
        ),
      },
      {
        title: "Code",
        dataIndex: "code",
        key: "code",
        render: (code) => code || "—",
      },
      {
        title: "Manager",
        key: "manager",
        render: (_, row) => row.manager?.name ?? "—",
      },
      {
        title: "Members",
        key: "members",
        width: 100,
        render: (_, row) => row._count?.users ?? 0,
      },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "isActive",
        width: 110,
        render: (active) =>
          active === false ? (
            <Tag color="default">Inactive</Tag>
          ) : (
            <Tag color="green">Active</Tag>
          ),
      },
      ...(canWrite
        ? [
            {
              title: "Actions",
              key: "actions",
              width: 160,
              render: (_, row) => (
                <RowActions
                  actions={[
                    {
                      key: "edit",
                      label: "Edit",
                      type: "link",
                      onClick: () => openEdit(row),
                    },
                    {
                      key: "delete",
                      label: "Delete",
                      type: "link",
                      danger: true,
                      onClick: () => onDelete(row),
                    },
                  ]}
                />
              ),
            },
          ]
        : []),
    ],
    [canWrite],
  );

  const showEmpty =
    !loading && !error && rows.length === 0 && !debouncedSearch;

  return (
    <ListPageLayout
      title="Departments"
      subtitle="Organization departments and reporting structure"
      backPath={Constants.Paths.ADMIN_SETTINGS}
      roleTag="Org Structure"
      isLoading={loading && rows.length === 0}
      isError={Boolean(error) && rows.length === 0}
      error={error}
      onRetry={load}
      errorTitle="Failed to load departments"
      extra={
        canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Add department
          </Button>
        ) : null
      }
      filters={
        <Input
          allowClear
          placeholder="Search by name or code..."
          prefix={<SearchOutlined />}
          style={{ width: 280, maxWidth: "100%" }}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search departments"
        />
      }
    >
      {showEmpty ? (
        <EmptyState
          title="No departments yet"
          description="Create departments like IT, HR, or Customer Support to organize your team."
          actionLabel={canWrite ? "Add department" : undefined}
          onAction={canWrite ? openCreate : undefined}
        />
      ) : (
        <DataTable
          rowKey="id"
          columns={columns}
          dataSource={rows}
          meta={meta}
          loading={loading && rows.length > 0}
          onChange={onTableChange}
        />
      )}

      <Modal
        title={editing ? "Edit department" : "Add department"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={onSave}
        confirmLoading={saving}
        destroyOnClose
        okText={editing ? "Save" : "Create"}
      >
        <Form form={form} layout="vertical" requiredMark="optional">
          <Form.Item
            name="name"
            label="Department name"
            rules={[
              { required: true, message: "Name is required" },
              { max: 128 },
            ]}
          >
            <Input placeholder="e.g. IT, Operations, Customer Support" />
          </Form.Item>
          <Form.Item name="code" label="Short code" rules={[{ max: 32 }]}>
            <Input placeholder="e.g. IT, OPS, CS" />
          </Form.Item>
          <Form.Item
            name="email"
            label="Department email"
            rules={[{ type: "email", message: "Please enter a valid email" }]}
          >
            <Input placeholder="e.g. support@example.com (optional)" />
          </Form.Item>
          <Form.Item
            name="managerId"
            label="Department manager"
            extra="Select manager for this department"
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select manager"
              options={userOptions}
            />
          </Form.Item>
          {editing && (
            <Form.Item
              name="isActive"
              label="Active"
              valuePropName="checked"
              extra="Inactive departments stay on history but are hidden from new assignments"
            >
              <Switch checkedChildren="On" unCheckedChildren="Off" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </ListPageLayout>
  );
}
