import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from "antd";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import ListPageLayout from "@components/ui/ListPageLayout";
import TableCard from "@components/ui/TableCard";
import DataTable from "@components/DataTable";
import Services from "@services";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { P } from "@helpers/permissions";
import { useListPageState } from "@hooks/useListPageState";
import { useSearchAction } from "@hooks/useSearchAction";

const { Text, Paragraph } = Typography;

const BASE_ROLE_OPTIONS = [
  { value: "ORG_ADMIN", label: "Org admin portal" },
  { value: "EMPLOYEE", label: "Employee portal" },
];

const DEFAULT_VISIBILITY = [
  {
    key: "OWN",
    label: "Only my tickets",
    description: "Tickets I created or that are assigned to me",
  },
  {
    key: "ASSIGNED",
    label: "Assigned to me",
    description: "Queue focused on my assignments",
  },
  {
    key: "DEPARTMENT",
    label: "My department tickets",
    description: "Own/assigned + tickets in my department",
  },
  {
    key: "BRANCH",
    label: "My branch tickets",
    description: "Own/assigned + tickets in any assigned branch",
  },
  {
    key: "ORGANIZATION",
    label: "All organization tickets",
    description: "Every ticket in the organization",
  },
];

function PermissionModulesEditor({
  modules,
  flatItems,
  value = [],
  onChange,
  disabled,
}) {
  const selected = new Set(value);

  const toggleModule = (keys, checked) => {
    const next = new Set(selected);
    keys.forEach((k) => {
      if (checked) next.add(k);
      else next.delete(k);
    });
    onChange?.([...next]);
  };

  if (modules?.length) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          maxHeight: 360,
          overflow: "auto",
          paddingRight: 4,
        }}
      >
        {modules.map((mod) => {
          const keys = (mod.permissions ?? []).map((p) => p.key);
          const allOn = keys.length > 0 && keys.every((k) => selected.has(k));
          const someOn = keys.some((k) => selected.has(k));
          return (
            <div
              key={mod.key}
              style={{
                border: "1px solid #e8ecf1",
                borderRadius: 10,
                padding: 12,
                background: "#fafbfc",
              }}
            >
              <Space
                style={{
                  width: "100%",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
                wrap
              >
                <Text strong>{mod.label}</Text>
                {!disabled && (
                  <Space size={4}>
                    <Button
                      type="link"
                      size="small"
                      onClick={() => toggleModule(keys, true)}
                    >
                      Grant all
                    </Button>
                    <Button
                      type="link"
                      size="small"
                      danger={someOn}
                      onClick={() => toggleModule(keys, false)}
                      disabled={!someOn}
                    >
                      Clear
                    </Button>
                  </Space>
                )}
              </Space>
              <Checkbox.Group
                value={value}
                onChange={onChange}
                disabled={disabled}
                style={{ display: "flex", flexDirection: "column", gap: 6 }}
              >
                {(mod.permissions ?? []).map((p) => (
                  <Checkbox key={p.key} value={p.key}>
                    {p.label}
                    {allOn ? null : null}
                  </Checkbox>
                ))}
              </Checkbox.Group>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <Checkbox.Group
      value={value}
      onChange={onChange}
      disabled={disabled}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        maxHeight: 320,
        overflow: "auto",
      }}
    >
      {(flatItems ?? []).map((item) => (
        <Checkbox key={item.key} value={item.key}>
          {item.label}
        </Checkbox>
      ))}
    </Checkbox.Group>
  );
}

export default function OrgRolesPage() {
  const notify = useNotifier();
  const { search, onSearchChange } = useListPageState();
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState({
    permissions: [],
    modules: [],
    ticketVisibilityOptions: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [rolesRes, catalogRes] = await Promise.all([
        Services.listOrgRoles(),
        Services.getPermissionsCatalog(),
      ]);
      setRoles(rolesRes?.data ?? []);
      const raw = catalogRes?.data;
      if (Array.isArray(raw)) {
        setCatalog({
          permissions: raw,
          modules: [],
          ticketVisibilityOptions: DEFAULT_VISIBILITY,
        });
      } else {
        setCatalog({
          permissions: raw?.permissions ?? [],
          modules: raw?.modules ?? [],
          ticketVisibilityOptions:
            raw?.ticketVisibilityOptions ?? DEFAULT_VISIBILITY,
        });
      }
    } catch (err) {
      setLoadError(err);
      notify("error", {
        message: "Failed to load roles",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const permissionItems = useMemo(() => {
    if (catalog.modules?.length) {
      return catalog.modules.flatMap((m) =>
        (m.permissions ?? []).map((p) => ({
          key: p.key,
          label: `${m.label}: ${p.label}`,
        })),
      );
    }
    return catalog.permissions ?? [];
  }, [catalog]);

  const visibilityOptions =
    catalog.ticketVisibilityOptions ?? DEFAULT_VISIBILITY;

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name?.toLowerCase().includes(q) ||
        r.slug?.toLowerCase().includes(q) ||
        r.description?.toLowerCase().includes(q),
    );
  }, [roles, search]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      baseRole: "EMPLOYEE",
      portalAccess: true,
      ticketVisibility: "OWN",
      permissions: [
        P.TICKETS_READ,
        P.TICKETS_CREATE,
        P.TICKETS_COMMENT,
        P.DEPARTMENTS_READ,
        P.BRANCHES_READ,
      ],
    });
    setModalOpen(true);
  };
  useSearchAction("add", true, openCreate);

  const openEdit = (role) => {
    setEditing(role);
    form.setFieldsValue({
      name: role.name,
      description: role.description,
      permissions: role.permissions,
      ticketVisibility: role.ticketVisibility ?? "OWN",
      portalAccess: role.portalAccess !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      if (editing) {
        await Services.updateOrgRole(editing.id, {
          name: values.name,
          description: values.description,
          permissions: values.permissions,
          ticketVisibility: values.ticketVisibility,
          portalAccess: values.portalAccess,
        });
        notify("success", { message: "Role updated" });
      } else {
        await Services.createOrgRole(values);
        notify("success", { message: "Role created" });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      if (!err?.errorFields) {
        notify("error", {
          message: "Save failed",
          description: Helpers.errorHandler(err),
        });
      }
    }
  };

  const columns = useMemo(
    () => [
      { title: "Name", dataIndex: "name", key: "name" },
      {
        title: "Slug",
        dataIndex: "slug",
        key: "slug",
        render: (s) => <Tag>{s}</Tag>,
      },
      {
        title: "Portal access",
        key: "portalAccess",
        width: 140,
        render: (_, row) =>
          row.portalAccess === false ? (
            <Tag color="default">Cannot login</Tag>
          ) : (
            <Tag color={row.baseRole === "ORG_ADMIN" ? "blue" : "green"}>
              {BASE_ROLE_OPTIONS.find((o) => o.value === row.baseRole)?.label ??
                row.baseRole}
            </Tag>
          ),
      },
      {
        title: "Users",
        dataIndex: "userCount",
        key: "userCount",
        align: "center",
        render: (count) => <Text>{count ?? 0}</Text>,
      },
      {
        title: "Ticket visibility",
        dataIndex: "ticketVisibility",
        key: "ticketVisibility",
        render: (v) =>
          visibilityOptions.find((o) => o.key === v)?.label ?? v ?? "—",
      },
      {
        title: "Permissions",
        dataIndex: "permissions",
        key: "permissions",
        render: (p) => (
          <Text type="secondary">{p?.length ?? 0} granted</Text>
        ),
      },
      {
        title: "",
        key: "action",
        render: (_, row) => (
          <Button type="link" onClick={() => openEdit(row)}>
            {row.isBuiltIn ? "Edit access" : "Edit"}
          </Button>
        ),
      },
    ],
    [visibilityOptions],
  );

  const lockOwner = !!editing?.isBuiltIn && editing.slug === "org-owner";

  return (
    <ListPageLayout
      title="Roles & Permissions"
      subtitle="Grant or block pages and actions; set ticket scope (including branch-wise)"
      backPath="/super-admin/settings"
      roleTag="Access Control"
      wrapTable={false}
      isLoading={loading && roles.length === 0}
      isError={Boolean(loadError) && roles.length === 0}
      error={loadError}
      onRetry={load}
      errorTitle="Failed to load roles"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          New role
        </Button>
      }
      filters={
        <Input
          allowClear
          placeholder="Search roles..."
          prefix={<SearchOutlined />}
          style={{ width: 260 }}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="How access works"
        description={
          <div>
            <Paragraph style={{ marginBottom: 6 }}>
              <Text strong>Permissions</Text> — tick what this role can open
              (Tickets, Users, Branches, Reports, …). Untick to block. Use{" "}
              <Text strong>Grant all / Clear</Text> per section when editing.
            </Paragraph>
            <Paragraph style={{ marginBottom: 6 }}>
              <Text strong>Ticket visibility</Text> — which tickets appear in
              lists. For <Text strong>My branch tickets</Text>, give the user{" "}
              <Text strong>Assigned branches</Text> (and a{" "}
              <Text strong>Primary branch</Text>) under Users → Branch Access.
              They see tickets tagged with any assigned branch.
            </Paragraph>
            <Paragraph style={{ marginBottom: 0 }}>
              <Text strong>Portal login</Text> — off blocks sign-in entirely.
              Org Owner keeps full access; other roles only get what you grant.
            </Paragraph>
          </div>
        }
      />

      <TableCard>
        <DataTable
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={filteredRoles}
          pagination={{ pageSize: 10 }}
        />
      </TableCard>

      <Modal
        title={editing ? `Edit ${editing.name}` : "Create role"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        okText="Save"
        width={720}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          {!editing && (
            <>
              <Form.Item
                name="name"
                label="Role name"
                rules={[{ required: true }]}
              >
                <Input placeholder="e.g. Branch Supervisor" />
              </Form.Item>
              <Form.Item
                name="slug"
                label="Slug"
                rules={[
                  { required: true },
                  {
                    pattern: /^[a-z0-9-]+$/,
                    message: "Lowercase letters, numbers, hyphens",
                  },
                ]}
              >
                <Input placeholder="branch-supervisor" />
              </Form.Item>
              <Form.Item
                name="portalAccess"
                label="Allow portal login"
                valuePropName="checked"
                extra="Off = users with this role cannot sign into any portal"
              >
                <Switch checkedChildren="Can login" unCheckedChildren="Cannot" />
              </Form.Item>
              <Form.Item
                name="baseRole"
                label="Portal type"
                rules={[{ required: true }]}
                extra="Which portal they use when login is allowed — cannot change after create"
              >
                <Select options={BASE_ROLE_OPTIONS} />
              </Form.Item>
            </>
          )}
          {editing && (
            <Form.Item name="name" label="Role name">
              <Input disabled={lockOwner} />
            </Form.Item>
          )}
          {editing && (
            <Form.Item
              name="portalAccess"
              label="Allow portal login"
              valuePropName="checked"
              extra="Off = these users cannot sign in"
            >
              <Switch
                checkedChildren="Can login"
                unCheckedChildren="Cannot"
                disabled={editing.slug === "org-owner"}
              />
            </Form.Item>
          )}
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} disabled={lockOwner} />
          </Form.Item>
          <Form.Item
            name="ticketVisibility"
            label="Ticket visibility (scope)"
            rules={[{ required: true }]}
            extra="Controls which tickets this role can see — independent of page permissions"
          >
            <Select
              options={visibilityOptions.map((o) => ({
                value: o.key,
                label: o.description ? `${o.label} — ${o.description}` : o.label,
              }))}
              disabled={lockOwner}
            />
          </Form.Item>
          <Form.Item
            name="permissions"
            label="Page & action permissions"
            rules={[{ required: true, message: "Select at least one permission" }]}
            extra="Untick to block access. Organization structure includes Branches and Departments."
          >
            <PermissionModulesEditor
              modules={catalog.modules}
              flatItems={permissionItems}
              disabled={lockOwner}
            />
          </Form.Item>
        </Form>
      </Modal>
    </ListPageLayout>
  );
}
