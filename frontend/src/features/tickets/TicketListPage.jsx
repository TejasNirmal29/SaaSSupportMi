import React, {
  useState,
  useMemo,
  Suspense,
  useEffect,
  useRef,
  useCallback,
} from "react";
import {
  Input,
  Button,
  Card,
  Flex,
  Typography,
  Space,
  Tag,
  DatePicker,
  Tooltip,
  Spin,
  Select,
  Dropdown,
} from "antd";
import {
  SearchOutlined,
  PlusOutlined,
  UserAddOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  SyncOutlined,
  ClockCircleOutlined,
  EditOutlined,
  FilterFilled,
  MoreOutlined,
  EyeOutlined,
  EnvironmentOutlined,
} from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { useDebounce } from "use-debounce";
import dayjs from "dayjs";
import { ListPageLayout, TableCard } from "@components/ui";
import DataTable from "@components/DataTable";
import SlaBadge from "@features/tickets/components/SlaBadge";
import SaveSavedViewModal from "@features/helpdesk/components/SaveSavedViewModal";
import {
  buildTicketListFilters,
  formatSavedViewFilters,
  BRAND,
} from "@features/helpdesk/helpdeskUtils";
import {
  TICKET_LIST_PRESETS,
  TICKET_PRIORITY,
  TICKET_STATUS,
  STATUS_FILTER_OPTIONS,
  PRIORITY_FILTER_OPTIONS,
  CHANNEL_FILTER_OPTIONS,
} from "@constants/tickets";
import { useListTicketsQuery } from "@redux/api/ticketApi";
import {
  useListSavedViewsQuery,
  useCreateSavedViewMutation,
  useDeleteSavedViewMutation,
} from "@redux/api/helpdeskApi";
import { useGetTicketCategoryOptionsQuery } from "@redux/api/serviceApi";
import Helpers from "@helpers/common";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";
import { useBranch } from "@contexts/BranchContext";
import TicketChannelTag, {
  formatTicketParty,
} from "@features/tickets/components/TicketChannelTag";
import { safeExternalUrl } from "@helpers/safeUrl";

const AssignUserModal = React.lazy(
  () => import("@components/AssignUserModal"),
);
const CloseTicketModal = React.lazy(
  () => import("@components/CloseTicketModal"),
);
const PartialDoneModal = React.lazy(
  () => import("@components/PartialDoneModal"),
);
const TicketsExportButton = React.lazy(
  () => import("@views/SuperAdmin/Tickets/ExportButton"),
);

const { Text } = Typography;
const { RangePicker } = DatePicker;

const STATUS_MAP = Object.fromEntries(
  Object.entries(TICKET_STATUS).map(([k, v]) => [
    k,
    {
      color: v.color,
      text: v.label,
      icon:
        k === "OPEN" ? (
          <ClockCircleOutlined />
        ) : k === "IN_PROGRESS" ? (
          <SyncOutlined spin />
        ) : (
          <CheckCircleOutlined />
        ),
    },
  ]),
);

const EllipsisText = ({ text, strong }) => (
  <Tooltip title={text}>
    <Text strong={strong} ellipsis style={{ display: "block", maxWidth: 160 }}>
      {text || "—"}
    </Text>
  </Tooltip>
);

/**
 * Shared ticket list — CRMMI structure (presets + saved views + filters).
 * @param {"admin"|"agent"} variant
 */
export default function TicketListPage({ variant = "admin" }) {
  const isAdmin = variant === "admin";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useSelector((state) => state.auth.user);
  const hasSla = hasPlanFeature(user, "sla");

  const basePath = isAdmin ? "/super-admin/tickets" : "/agent/tickets";
  const homePath = isAdmin ? "/super-admin/home" : "/agent/home";
  const title = isAdmin ? "Tickets" : "My Tickets";
  const subtitle = isAdmin
    ? "Create, assign, and track support tickets"
    : "Work your assigned ticket queue";

  const [assignTarget, setAssignTarget] = useState(null);
  const [closeTarget, setCloseTarget] = useState(null);
  const [partialTarget, setPartialTarget] = useState(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 400);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [dateRange, setDateRange] = useState([]);
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [priorityFilter, setPriorityFilter] = useState(undefined);
  const [channelFilter, setChannelFilter] = useState(undefined);
  const [fulfillmentFilter, setFulfillmentFilter] = useState(undefined);
  const [approvalFilter, setApprovalFilter] = useState(undefined);
  const [pendingClosureFilter, setPendingClosureFilter] = useState(undefined);
  const [categoryFilter, setCategoryFilter] = useState(undefined);
  const [presetFilter, setPresetFilter] = useState(undefined);
  const [activeViewId, setActiveViewId] = useState(null);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const appliedDefaultRef = useRef(false);
  const appliedUrlPresetRef = useRef(false);

  const { data: categoryRes } = useGetTicketCategoryOptionsQuery(undefined, {
    skip: !isAdmin,
  });
  const { data: savedViews = [], isLoading: isSavedViewsLoading } =
    useListSavedViewsQuery();
  const [createSavedView, { isLoading: savingView }] =
    useCreateSavedViewMutation();
  const [deleteSavedView] = useDeleteSavedViewMutation();
  const { branchQueryParam, membershipError, hydrated } = useBranch();

  const categoryOptions = useMemo(
    () =>
      (categoryRes?.data ?? []).map((c) => ({ label: c.name, value: c.id })),
    [categoryRes],
  );

  const listPresets = useMemo(() => {
    if (hasSla) return TICKET_LIST_PRESETS;
    return TICKET_LIST_PRESETS.filter((p) => p.value !== "overdue");
  }, [hasSla]);

  const params = useMemo(
    () => ({
      ...buildTicketListFilters({
        presetFilter,
        statusFilter,
        priorityFilter,
        channelFilter,
        fulfillmentFilter,
        approvalFilter,
        pendingClosureFilter,
        categoryFilter,
        debouncedSearch,
        dateRange,
        dayjs,
      }),
      page,
      limit,
      branchId:
        branchQueryParam && branchQueryParam !== "all"
          ? branchQueryParam
          : undefined,
    }),
    [
      page,
      limit,
      debouncedSearch,
      statusFilter,
      priorityFilter,
      channelFilter,
      fulfillmentFilter,
      approvalFilter,
      pendingClosureFilter,
      categoryFilter,
      presetFilter,
      dateRange,
      branchQueryParam,
    ],
  );

  const {
    data: response,
    isLoading: isTicketsLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useListTicketsQuery(params, {
    skip: !hydrated || membershipError || branchQueryParam === undefined,
  });

  const applySavedView = useCallback(
    (view) => {
      const f = view.filters ?? {};
      setActiveViewId(view.id);
      setPresetFilter(
        f.preset || (f.overdue === true ? "overdue" : undefined),
      );
      setStatusFilter(f.status || undefined);
      setPriorityFilter(f.priority || undefined);
      setChannelFilter(f.channel || undefined);
      setFulfillmentFilter(f.fulfillmentType || undefined);
      setApprovalFilter(f.approvalStatus || undefined);
      setPendingClosureFilter(f.pendingClosureValidation || undefined);
      setCategoryFilter(f.categoryId || undefined);
      setSearch(f.search ?? "");
      if (f.fromDate && f.toDate) {
        setDateRange([dayjs(f.fromDate), dayjs(f.toDate)]);
      } else {
        setDateRange([]);
      }
      setPage(1);
    },
    [],
  );

  useEffect(() => {
    if (appliedUrlPresetRef.current) return;
    const urlPreset = searchParams.get("preset");
    const urlStatus = searchParams.get("status");
    const urlPriority = searchParams.get("priority");
    const urlOverdue = searchParams.get("overdue");
    if (urlPreset || urlStatus || urlPriority || urlOverdue) {
      appliedUrlPresetRef.current = true;
      if (urlPreset) {
        setPresetFilter(urlPreset === "all" ? undefined : urlPreset);
      } else if (urlOverdue === "true") {
        setPresetFilter("overdue");
      }
      if (urlStatus) setStatusFilter(urlStatus);
      if (urlPriority) setPriorityFilter(urlPriority);
      setPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    if (
      appliedDefaultRef.current ||
      !savedViews.length ||
      appliedUrlPresetRef.current
    ) {
      return;
    }
    const defaultView = savedViews.find((v) => v.isDefault);
    if (defaultView) {
      appliedDefaultRef.current = true;
      applySavedView(defaultView);
    }
  }, [savedViews, applySavedView]);

  const resetFilters = () => {
    setSearch("");
    setDateRange([]);
    setStatusFilter(undefined);
    setPriorityFilter(undefined);
    setChannelFilter(undefined);
    setFulfillmentFilter(undefined);
    setApprovalFilter(undefined);
    setPendingClosureFilter(undefined);
    setCategoryFilter(undefined);
    setPresetFilter(undefined);
    setActiveViewId(null);
    setPage(1);
  };

  const hasFilters =
    search ||
    dateRange.length > 0 ||
    statusFilter ||
    priorityFilter ||
    channelFilter ||
    fulfillmentFilter ||
    approvalFilter ||
    pendingClosureFilter ||
    categoryFilter ||
    presetFilter;

  const currentFilterSummary = formatSavedViewFilters(
    buildTicketListFilters({
      presetFilter,
      statusFilter,
      priorityFilter,
      channelFilter,
      fulfillmentFilter,
      approvalFilter,
      pendingClosureFilter,
      categoryFilter,
      debouncedSearch,
      dateRange,
      dayjs,
    }),
  );

  const handleSaveView = async ({ name, isDefault }) => {
    try {
      await createSavedView({
        name,
        isDefault,
        filters: buildTicketListFilters({
          presetFilter,
          statusFilter,
          priorityFilter,
          channelFilter,
          fulfillmentFilter,
          approvalFilter,
          pendingClosureFilter,
          categoryFilter,
          debouncedSearch,
          dateRange,
          dayjs,
        }),
      }).unwrap();
      setSaveViewOpen(false);
    } catch (err) {
      Helpers.errorHandler(err);
    }
  };

  const getColumnFilterProps = (dataIndex, type, options = []) => ({
    filterIcon: (filtered) => (
      <FilterFilled style={{ color: filtered ? BRAND : "#bfbfbf" }} />
    ),
    filterDropdown: ({
      setSelectedKeys,
      selectedKeys,
      confirm,
      clearFilters,
    }) => (
      <Card
        size="small"
        bordered={false}
        style={{ boxShadow: "0 4px 12px rgba(0,0,0,0.15)", padding: 4 }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div style={{ marginBottom: 10 }}>
          {type === "date" ? (
            <RangePicker
              value={selectedKeys[0]}
              onChange={(val) => setSelectedKeys(val ? [val] : [])}
              style={{ width: 250 }}
            />
          ) : (
            <Select
              showSearch
              allowClear
              placeholder={`Select ${dataIndex}`}
              value={selectedKeys[0]}
              onChange={(val) => setSelectedKeys(val ? [val] : [])}
              style={{ width: 200 }}
              options={options}
            />
          )}
        </div>
        <Flex justify="space-between">
          <Button
            type="link"
            size="small"
            danger
            onClick={() => {
              clearFilters();
              confirm();
            }}
          >
            Reset
          </Button>
          <Button
            type="primary"
            size="small"
            style={{ background: BRAND, borderRadius: 4 }}
            onClick={() => confirm()}
          >
            Apply
          </Button>
        </Flex>
      </Card>
    ),
  });

  const handleStop = (e, cb) => {
    e.stopPropagation();
    cb?.();
  };

  const columns = useMemo(
    () => [
      {
        title: "Ticket No",
        dataIndex: "ticketNo",
        width: 160,
        fixed: isAdmin ? undefined : "left",
        render: (t) => (
          <Text strong style={{ color: BRAND, fontFamily: "monospace" }}>
            {t}
          </Text>
        ),
      },
      {
        title: "Date",
        dataIndex: "createdAt",
        width: 140,
        ...getColumnFilterProps("Date", "date"),
        filteredValue: dateRange.length ? [dateRange] : null,
        render: (d) => (
          <Text type="secondary" style={{ fontSize: 12 }}>
            {Helpers.formatDate(d)}
          </Text>
        ),
      },
      {
        title: "Channel",
        dataIndex: "channel",
        width: 120,
        ...getColumnFilterProps("Channel", "select", CHANNEL_FILTER_OPTIONS),
        filteredValue:
          channelFilter === "VENDOR" || fulfillmentFilter === "EXTERNAL_VENDOR"
            ? ["VENDOR"]
            : channelFilter
              ? [channelFilter]
              : null,
        render: (channel, row) => (
          <TicketChannelTag
            channel={channel}
            fulfillmentType={row.fulfillmentType}
            vendorAssignments={row.vendorAssignments}
          />
        ),
      },
      {
        title: "Requester",
        width: 200,
        key: "party",
        render: (_, row) => (
          <EllipsisText text={formatTicketParty(row)} strong />
        ),
      },
      {
        title: "Category",
        dataIndex: "categoryId",
        width: 150,
        ...(isAdmin
          ? getColumnFilterProps("Category", "select", categoryOptions)
          : {}),
        filteredValue: categoryFilter ? [categoryFilter] : null,
        render: (_, row) => (
          <Tag color="purple" style={{ borderRadius: 12, padding: "2px 10px" }}>
            {row.category?.name || "—"}
          </Tag>
        ),
      },
      {
        title: "Priority",
        dataIndex: "priority",
        width: 120,
        ...getColumnFilterProps("Priority", "select", PRIORITY_FILTER_OPTIONS),
        filteredValue: priorityFilter ? [priorityFilter] : null,
        render: (p) => (
          <Tag
            color={TICKET_PRIORITY[p]?.color ?? "default"}
            style={{ borderRadius: 12, padding: "2px 10px" }}
          >
            {TICKET_PRIORITY[p]?.label ?? p}
          </Tag>
        ),
      },
      {
        title: "Status",
        dataIndex: "status",
        width: 140,
        ...getColumnFilterProps("Status", "select", STATUS_FILTER_OPTIONS),
        filteredValue: statusFilter ? [statusFilter] : null,
        render: (s) => {
          const m = STATUS_MAP[s] ?? { color: "default", text: s };
          return (
            <Tag
              color={m.color}
              icon={m.icon}
              style={{ borderRadius: 12, padding: "2px 10px" }}
            >
              {m.text}
            </Tag>
          );
        },
      },
      ...(hasSla
        ? [
            {
              title: "SLA",
              dataIndex: "slaStatus",
              width: 140,
              render: (_, row) =>
                row.slaStatus && row.slaStatus !== "none" ? (
                  <SlaBadge ticket={row} />
                ) : (
                  <Text type="secondary">—</Text>
                ),
            },
          ]
        : []),
      {
        title: "Actions",
        align: "center",
        width: isAdmin ? 120 : 80,
        fixed: isAdmin ? undefined : "right",
        render: (_, row) => {
          const menuItems = [
            {
              key: "view",
              label: "View Ticket",
              icon: <EyeOutlined />,
              onClick: (e) =>
                handleStop(e.domEvent, () => navigate(`${basePath}/${row.id}`)),
            },
            ...(isAdmin && row.status !== "CLOSED"
              ? [
                  {
                    key: "edit",
                    label: "Edit",
                    icon: <EditOutlined />,
                    onClick: (e) =>
                      handleStop(e.domEvent, () =>
                        navigate(`${basePath}/${row.id}/edit`),
                      ),
                  },
                  {
                    key: "partial",
                    label: "Mark In Progress",
                    icon: <SyncOutlined />,
                    onClick: (e) =>
                      handleStop(e.domEvent, () => setPartialTarget(row)),
                  },
                  {
                    key: "assign",
                    label: "Assign User",
                    icon: <UserAddOutlined />,
                    onClick: (e) =>
                      handleStop(e.domEvent, () => setAssignTarget(row)),
                  },
                  {
                    key: "close",
                    label: "Resolve / Close",
                    danger: true,
                    icon: <CheckCircleOutlined />,
                    onClick: (e) =>
                      handleStop(e.domEvent, () => setCloseTarget(row)),
                  },
                ]
              : []),
            ...(!isAdmin && row.status !== "CLOSED"
              ? [
                  ...(hasPermission(user, P.TICKETS_UPDATE)
                    ? [
                        {
                          key: "partial",
                          label: "Mark In Progress",
                          icon: <SyncOutlined />,
                          onClick: (e) =>
                            handleStop(e.domEvent, () => setPartialTarget(row)),
                        },
                      ]
                    : []),
                  ...(hasPermission(user, P.TICKETS_RESOLVE) ||
                  hasPermission(user, P.TICKETS_CLOSE)
                    ? [
                        {
                          key: "close",
                          label: "Close Ticket",
                          danger: true,
                          icon: <CheckCircleOutlined />,
                          onClick: (e) =>
                            handleStop(e.domEvent, () => setCloseTarget(row)),
                        },
                      ]
                    : []),
                ]
              : []),
            ...(!isAdmin &&
            safeExternalUrl(row.customer?.gmapLink)
              ? [
                  {
                    key: "navigate",
                    label: (
                      <a
                        href={safeExternalUrl(row.customer.gmapLink)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Navigate
                      </a>
                    ),
                    icon: <EnvironmentOutlined />,
                  },
                ]
              : []),
          ];

          return (
            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button
                type="text"
                icon={<MoreOutlined />}
                onClick={(e) => e.stopPropagation()}
              />
            </Dropdown>
          );
        },
      },
    ],
    [
      navigate,
      basePath,
      isAdmin,
      categoryOptions,
      statusFilter,
      priorityFilter,
      channelFilter,
      categoryFilter,
      fulfillmentFilter,
      dateRange,
      hasSla,
    ],
  );

  const handleTableChange = (pagination, filters) => {
    setPage(pagination.current);
    setLimit(pagination.pageSize);
    setActiveViewId(null);

    if (filters.createdAt) setDateRange(filters.createdAt[0] || []);
    else setDateRange([]);

    setStatusFilter(filters.status?.[0]);
    setPriorityFilter(filters.priority?.[0]);
    const selectedChannel = filters.channel?.[0];
    setChannelFilter(selectedChannel);
    setFulfillmentFilter(
      selectedChannel === "VENDOR" ? "EXTERNAL_VENDOR" : undefined,
    );
    if (isAdmin) {
      setCategoryFilter(filters.categoryId?.[0]);
    }
  };

  return (
    <ListPageLayout
      title={title}
      subtitle={subtitle}
      backPath={homePath}
      wrapTable={false}
      isLoading={
        !hydrated ||
        (!membershipError &&
          (isTicketsLoading || branchQueryParam === undefined)) ||
        isSavedViewsLoading
      }
      isError={membershipError || isError}
      error={
        membershipError
          ? { message: "No branch assigned. Ask an admin to set Branch Access." }
          : error
      }
      onRetry={refetch}
      errorTitle={
        membershipError
          ? "No branch access"
          : "Failed to load tickets"
      }
      extra={
        <Flex wrap="wrap" gap={8} align="center" justify="flex-end">
          {isAdmin ? (
            <Suspense fallback={null}>
              <TicketsExportButton filters={params} />
            </Suspense>
          ) : null}
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ background: BRAND, borderRadius: 8 }}
            onClick={() => navigate(`${basePath}/new`)}
          >
            New Ticket
          </Button>
        </Flex>
      }
      filters={
        <Flex vertical gap={12} style={{ width: "100%" }}>
          <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
            <Space wrap>
              <Button
                type={!channelFilter && !fulfillmentFilter ? "primary" : "default"}
                size="small"
                onClick={() => {
                  setActiveViewId(null);
                  setChannelFilter(undefined);
                  setFulfillmentFilter(undefined);
                  setPage(1);
                }}
              >
                All Tickets
              </Button>
              <Button
                type={channelFilter === "INTERNAL" && fulfillmentFilter === "INTERNAL_TEAM" ? "primary" : "default"}
                size="small"
                onClick={() => {
                  setActiveViewId(null);
                  setChannelFilter("INTERNAL");
                  setFulfillmentFilter("INTERNAL_TEAM");
                  setPage(1);
                }}
              >
                Internal Tickets
              </Button>
              <Button
                type={channelFilter === "EXTERNAL" && !fulfillmentFilter ? "primary" : "default"}
                size="small"
                onClick={() => {
                  setActiveViewId(null);
                  setChannelFilter("EXTERNAL");
                  setFulfillmentFilter(undefined);
                  setPage(1);
                }}
              >
                Customer Tickets
              </Button>
              <Button
                type={channelFilter === "VENDOR" || fulfillmentFilter === "EXTERNAL_VENDOR" ? "primary" : "default"}
                size="small"
                onClick={() => {
                  setActiveViewId(null);
                  setChannelFilter("VENDOR");
                  setFulfillmentFilter("EXTERNAL_VENDOR");
                  setPage(1);
                }}
              >
                Vendor Tickets
              </Button>
            </Space>
            <Space wrap>
              <Button
                size="small"
                type={approvalFilter === "PENDING_APPROVAL" ? "primary" : "default"}
                onClick={() => {
                  setActiveViewId(null);
                  setApprovalFilter(approvalFilter === "PENDING_APPROVAL" ? undefined : "PENDING_APPROVAL");
                  setPage(1);
                }}
              >
                Pending Approvals
              </Button>
              <Button
                size="small"
                type={pendingClosureFilter ? "primary" : "default"}
                onClick={() => {
                  setActiveViewId(null);
                  setPendingClosureFilter(pendingClosureFilter ? undefined : true);
                  setPage(1);
                }}
              >
                Pending Closure Validation
              </Button>
            </Space>
          </Flex>
          <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
            <Input
              placeholder="Search by ticket no, customer..."
              prefix={<SearchOutlined />}
              allowClear
              style={{ width: "min(100%, 360px)", flex: "1 1 280px", borderRadius: 8 }}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            {hasFilters && (
              <Button
                type="link"
                danger
                icon={<ClearOutlined />}
                onClick={resetFilters}
              >
                Clear All
              </Button>
            )}
          </Flex>
          <Flex justify="space-between" align="center" gap={8} wrap="wrap">
            <Flex gap={8} wrap="wrap" align="center">
              {listPresets.map((p) => (
                <Button
                  key={p.label}
                  type={presetFilter === p.value ? "primary" : "default"}
                  size="small"
                  style={
                    presetFilter === p.value
                      ? { background: BRAND, borderColor: BRAND }
                      : undefined
                  }
                  onClick={() => {
                    setActiveViewId(null);
                    setPresetFilter(p.value);
                    setPage(1);
                  }}
                >
                  {p.label}
                </Button>
              ))}
              {savedViews.map((view) => (
                <Tag
                  key={view.id}
                  closable
                  color={activeViewId === view.id ? "purple" : "default"}
                  style={{ cursor: "pointer", margin: 0, padding: "2px 10px" }}
                  onClick={() => applySavedView(view)}
                  onClose={(e) => {
                    e.preventDefault();
                    deleteSavedView(view.id);
                    if (activeViewId === view.id) resetFilters();
                  }}
                >
                  {view.name}
                  {view.isDefault ? " ★" : ""}
                </Tag>
              ))}
            </Flex>
            <Button size="small" onClick={() => setSaveViewOpen(true)}>
              Save New View
            </Button>
          </Flex>
        </Flex>
      }
    >
      <SaveSavedViewModal
        open={saveViewOpen}
        onCancel={() => setSaveViewOpen(false)}
        onSubmit={handleSaveView}
        loading={savingView}
        filterSummary={currentFilterSummary}
      />

      <TableCard>
        <DataTable
          rowKey="id"
          columns={columns}
          dataSource={response?.data?.data ?? []}
          loading={isFetching && !isTicketsLoading}
          meta={response?.data?.meta}
          scroll={{ x: 1200 }}
          onChange={(cp, ps, filters) =>
            handleTableChange({ current: cp, pageSize: ps }, filters)
          }
          onRow={(record) => ({
            onClick: () => navigate(`${basePath}/${record.id}`),
            style: { cursor: "pointer" },
          })}
        />
      </TableCard>

      <Suspense fallback={<Spin fullscreen />}>
        {partialTarget && (
          <PartialDoneModal
            ticket={partialTarget}
            onClose={() => {
              setPartialTarget(null);
              refetch();
            }}
            role={isAdmin ? "ORG_ADMIN" : "EMPLOYEE"}
          />
        )}
        {isAdmin && assignTarget && (
          <AssignUserModal
            ticket={assignTarget}
            onClose={() => {
              setAssignTarget(null);
              refetch();
            }}
          />
        )}
        {closeTarget && (
          <CloseTicketModal
            ticket={closeTarget}
            isAdmin={isAdmin}
            onClose={() => {
              setCloseTarget(null);
              refetch();
            }}
          />
        )}
      </Suspense>
    </ListPageLayout>
  );
}
