// src/pages/super-admin/catalog/components/CatalogTable.jsx
import React, { useState, useMemo, useCallback } from "react";
import {
  Input, Button, Card, Space,
  Popconfirm, Tooltip,
} from "antd";
import { SearchOutlined, PlusOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";
import { useDebounce } from "use-debounce";
import DataTable from "@components/DataTable";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

/**
 * Props:
 *   data             — array of records (from parent's RTK query)
 *   meta             — pagination meta { total, page, limit, totalPages }
 *   isLoading        — boolean
 *   onSearch         — (search: string) => void
 *   onPageChange     — (page, limit) => void
 *   useDeleteMutation — RTK delete mutation hook  ← hook called HERE inside component, safe
 *   columns          — extra columns (actions appended automatically)
 *   onAdd            — () => void
 *   onEdit           — (record) => void
 *   addLabel         — default "Add"
 *   searchPlaceholder
 *   toolbarExtra     — optional ReactNode rendered between search and add button (e.g. a category dropdown)
 */
export default function CatalogTable({
  data,
  meta,
  isLoading,
  onSearch,
  onPageChange,
  useDeleteMutation,
  columns = [],
  onAdd,
  onEdit,
  addLabel = "Add",
  searchPlaceholder = "Search by name...",
  toolbarExtra = null,
  canWrite = true,
}) {
  const notify = useNotifier();
  const [search, setSearch] = useState("");
  const [debouncedSearch]   = useDebounce(search, 600);

  // ✅ Hook called at top level of this component — always safe
  const [deleteRecord, { isLoading: isDeleting }] = useDeleteMutation();

  // Notify parent when debounced search changes
  React.useEffect(() => {
    onSearch?.(debouncedSearch || undefined);
  }, [debouncedSearch, onSearch]);

  const handleDelete = useCallback(async (id) => {
    try {
      await deleteRecord(id).unwrap();
      notify("success", { message: "Deleted successfully" });
    } catch (err) {
      notify("error", {
        message: "Delete failed",
        description: Helpers.errorHandler(err),
      });
    }
  }, [deleteRecord, notify]);

  const actionColumn = useMemo(() => canWrite ? ({
    title:  "Actions",
    key:    "actions",
    align:  "right",
    width:  120,
    render: (_, row) => (
      <Space>
        <Tooltip title="Edit">
          <Button
            type="text"
            icon={<EditOutlined style={{ color: "var(--primary, #1677ff)" }} />}
            onClick={() => onEdit(row)}
          />
        </Tooltip>

        {row.isDefault || row.isOther ? (
          <Tooltip title="Default or system records cannot be deleted">
            <Button type="text" disabled icon={<DeleteOutlined />} />
          </Tooltip>
        ) : (
          <Popconfirm
            title="Delete this record?"
            description="This action cannot be undone."
            onConfirm={() => handleDelete(row.id)}
            okButtonProps={{ danger: true, loading: isDeleting }}
            okText="Delete"
          >
            <Button type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        )}
      </Space>
    ),
  }) : null, [canWrite, onEdit, handleDelete, isDeleting]);

  const allColumns = useMemo(
    () => actionColumn ? [...columns, actionColumn] : columns,
    [columns, actionColumn],
  );

  return (
    <>
      <Card bordered={false} style={{ marginBottom: 16, borderRadius: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          {/* Left side: search + any extra filter (e.g. category dropdown) */}
          <Space wrap>
            <Input
              placeholder={searchPlaceholder}
              prefix={<SearchOutlined />}
              style={{ maxWidth: 320, height: 38 }}
              value={search}
              onChange={(e) => { setSearch(e.target.value); onPageChange?.(1, meta?.limit ?? 10); }}
              allowClear
              onClear={() => { setSearch(""); onSearch?.(undefined); }}
            />
            {toolbarExtra}
          </Space>

          {/* Right side: add button */}
          {canWrite && (
            <Button type="primary" icon={<PlusOutlined />} onClick={onAdd} style={{ borderRadius: 8 }}>
              {addLabel}
            </Button>
          )}
        </div>
      </Card>

      <DataTable
        dataSource={data}
        columns={allColumns}
        meta={meta}
        loading={isLoading}
        onChange={onPageChange}
        rowKey="id"
      />
    </>
  );
}
