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

export default function BranchesPage() {
  const notify = useNotifier();
  const user = useSelector((state) => state.auth.user);
  const canWrite = hasPermission(user, P.BRANCHES_WRITE);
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
      const res = await Services.listBranches({
        page,
        limit,
        ...(debouncedSearch && { search: debouncedSearch }),
      });
      setRows(res?.data?.data ?? []);
      setMeta(res?.data?.meta ?? null);
    } catch (err) {
      setError(err);
      notify("error", {
        message: "Failed to load branches",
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
      address: row.address ?? "",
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
        address: values.address?.trim() || undefined,
        managerId: values.managerId || null,
      };
      if (editing) {
        await Services.updateBranch(editing.id, {
          ...payload,
          isActive: values.isActive,
        });
        notify("success", { message: "Branch updated" });
      } else {
        await Services.createBranch(payload);
        notify("success", { message: "Branch created" });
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
    const memberCount = row._count?.memberships ?? row._count?.users ?? 0;
    const ticketCount = row._count?.tickets ?? 0;
    Modal.confirm({
      title: `Delete “${row.name}”?`,
      content: (
        <div>
          <p style={{ marginBottom: 8 }}>
            This branch has no members or tickets. Deactivate branches with
            history so existing ticket links stay intact.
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
      okText: "Delete branch",
      okType: "danger",
      onOk: async () => {
        try {
          await Services.deleteBranch(row.id);
          notify("success", { message: "Branch deleted" });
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
        title: "Branch",
        key: "branch",
        render: (_, row) => (
          <div>
            <div style={{ fontWeight: 600 }}>{row.name}</div>
            {row.code ? (
              <div style={{ fontSize: 12, opacity: 0.65 }}>{row.code}</div>
            ) : null}
          </div>
        ),
      },
      {
        title: "Address",
        dataIndex: "address",
        key: "address",
        ellipsis: true,
        render: (v) => v || "—",
      },
      {
        title: "Manager",
        key: "manager",
        render: (_, row) => row.manager?.name ?? "—",
      },
      {
        title: "Members",
        key: "members",
        width: 96,
        render: (_, row) =>
          row._count?.memberships ?? row._count?.users ?? 0,
      },
      {
        title: "Tickets",
        key: "tickets",
        width: 96,
        render: (_, row) => row._count?.tickets ?? 0,
      },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "isActive",
        width: 110,
        render: (active) =>
          active === false ? (
            <Tag>Inactive</Tag>
          ) : (
            <Tag color="success">Active</Tag>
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
                    ...((row._count?.memberships ?? row._count?.users ?? 0) ===
                      0 &&
                    (row._count?.tickets ?? 0) === 0
                      ? [
                          {
                            key: "delete",
                            label: "Delete",
                            type: "link",
                            danger: true,
                            onClick: () => onDelete(row),
                          },
                        ]
                      : []),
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
      title="Branches"
      subtitle="Office locations, memberships, and ticket scope"
      backPath={Constants.Paths.ADMIN_SETTINGS}
      roleTag="Org Structure"
      isLoading={loading && rows.length === 0}
      isError={Boolean(error) && rows.length === 0}
      error={error}
      onRetry={load}
      errorTitle="Failed to load branches"
      extra={
        canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Add branch
          </Button>
        ) : null
      }
      filters={
        <Input
          allowClear
          placeholder="Search name, code, or address"
          prefix={<SearchOutlined />}
          style={{ width: 300, maxWidth: "100%" }}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search branches"
        />
      }
    >
      {showEmpty ? (
        <EmptyState
          title="No branches yet"
          description="Add offices like Head Office or Pune West, then assign them on users under Branch Access."
          actionLabel={canWrite ? "Add branch" : undefined}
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
        title={editing ? "Edit branch" : "Add branch"}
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
            label="Branch name"
            rules={[
              { required: true, message: "Name is required" },
              { max: 128 },
            ]}
          >
            <Input placeholder="e.g. Head Office, Pune West" />
          </Form.Item>
          <Form.Item name="code" label="Short code" rules={[{ max: 32 }]}>
            <Input placeholder="e.g. HQ, PNW" />
          </Form.Item>
          <Form.Item name="address" label="Address" rules={[{ max: 500 }]}>
            <Input.TextArea rows={2} placeholder="Street, city (optional)" />
          </Form.Item>
          <Form.Item
            name="managerId"
            label="Branch manager"
            extra="Optional — for reference only"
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
              extra="Inactive branches stay on history but are hidden from new assignments"
            >
              <Switch checkedChildren="On" unCheckedChildren="Off" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </ListPageLayout>
  );
}
