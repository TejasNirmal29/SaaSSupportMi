import { useState } from "react";
import { Modal, DatePicker, Space, Input } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";

const PURPLE = "#7F77DD";
const PURPLE_LIGHT = "#EEEDFE";
const PURPLE_DARK = "#3C3489";

const PRESETS = [
  { key: "this_month", label: "This month", icon: "📅" },
  { key: "last_month", label: "Last month", icon: "📅" },
  { key: "this_quarter", label: "This quarter", icon: "📅" },
  { key: "this_year", label: "This year", icon: "📅" },
  { key: "all_time", label: "All time", icon: "∞" },
];

const PRESET_LABELS = {
  this_month: "This month",
  last_month: "Last month",
  this_quarter: "This quarter",
  this_year: "This year",
  all_time: "All time",
};

/**
 * ExportDateModal
 *
 * Props:
 *   open         – boolean
 *   format       – "excel" | "csv" | "pdf"
 *   onConfirm    – (dateRange) => void
 *   onCancel     – () => void
 *   showLocation – boolean  (show city filter for attendance exports)
 *   cities       – string[] (list of available city names)
 */
const ExportDateModal = ({
  open,
  format,
  onConfirm,
  onCancel,
  showLocation = false,
  cities = [],
  extraContent = null,
}) => {
  const [dateMode, setDateMode] = useState("preset");
  const [preset, setPreset] = useState("this_month");
  const [customRange, setCustomRange] = useState([
    dayjs().startOf("month"),
    dayjs(),
  ]);
  const [citySearch, setCitySearch] = useState("");
  const [selectedCity, setSelectedCity] = useState("all");

  const filteredCities = cities.filter((c) =>
    c.toLowerCase().includes(citySearch.toLowerCase()),
  );

  const handleConfirm = () => {
    const dateRange =
      dateMode === "preset"
        ? { mode: "preset", preset, startDate: null, endDate: null }
        : {
            mode: "custom",
            preset: null,
            startDate: customRange?.[0]
              ? customRange[0].format("YYYY-MM-DD")
              : null,
            endDate: customRange?.[1]
              ? customRange[1].format("YYYY-MM-DD")
              : null,
          };

    onConfirm({
      ...dateRange,
      city: selectedCity === "all" ? undefined : selectedCity,
    });
  };

  const summaryLabel =
    dateMode === "preset"
      ? PRESET_LABELS[preset]
      : customRange?.[0] && customRange?.[1]
        ? `${customRange[0].format("DD MMM YYYY")} – ${customRange[1].format("DD MMM YYYY")}`
        : "No dates selected";

  const formatLabel = format ? format.toUpperCase() : "";
  const formatIcon =
    format === "pdf"
      ? "📄"
      : format === "excel"
        ? "📊"
        : "📃";

  return (
    <Modal
      title={
        <span style={{ fontSize: 15, fontWeight: 500 }}>
          Export as {formatLabel}
          {showLocation ? " — attendance by location" : ""}
        </span>
      }
      open={open}
      onCancel={onCancel}
      width={480}
      footer={null}
      styles={{ body: { paddingTop: 4 } }}
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>

        {/* Mode toggle */}
        <div
          style={{
            display: "flex",
            gap: 6,
            padding: 4,
            background: "#f4f4f4",
            borderRadius: 8,
          }}
        >
          {["preset", "custom"].map((mode) => (
            <button
              key={mode}
              onClick={() => setDateMode(mode)}
              style={{
                flex: 1,
                padding: "7px 0",
                borderRadius: 6,
                border: "none",
                background: dateMode === mode ? PURPLE : "transparent",
                color: dateMode === mode ? "#fff" : "#555",
                fontWeight: dateMode === mode ? 500 : 400,
                fontSize: 13,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {mode === "preset" ? "Preset" : "Custom range"}
            </button>
          ))}
        </div>

        {/* Preset grid */}
        {dateMode === "preset" && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 6,
            }}
          >
            {PRESETS.map((p) => {
              const active = preset === p.key;
              return (
                <button
                  key={p.key}
                  onClick={() => setPreset(p.key)}
                  style={{
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: active
                      ? `1.5px solid ${PURPLE}`
                      : "0.5px solid #e2e2e2",
                    background: active ? PURPLE_LIGHT : "#fafafa",
                    color: active ? PURPLE_DARK : "#333",
                    fontWeight: active ? 500 : 400,
                    fontSize: 13,
                    textAlign: "left",
                    cursor: "pointer",
                    transition: "all 0.15s",
                    gridColumn: p.key === "all_time" ? "span 2" : undefined,
                  }}
                >
                  <span style={{ marginRight: 7 }}>{p.icon}</span>
                  {p.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Custom range picker */}
        {dateMode === "custom" && (
          <div>
            <p
              style={{
                fontSize: 12,
                color: "#888",
                margin: "0 0 6px",
              }}
            >
              Select date range
            </p>
            <DatePicker.RangePicker
              value={customRange}
              onChange={(dates) => setCustomRange(dates)}
              style={{ width: "100%" }}
              format="YYYY-MM-DD"
              disabledDate={(d) => d && d > dayjs()}
              allowClear={false}
            />
          </div>
        )}

        {/* Location filter (attendance export only) */}
        {showLocation && (
          <div>
            <p
              style={{
                fontSize: 12,
                color: "#888",
                margin: "0 0 8px",
                fontWeight: 500,
              }}
            >
              Filter by location
            </p>
            <Input
              prefix={<SearchOutlined style={{ color: "#bbb" }} />}
              placeholder="Search city…"
              value={citySearch}
              onChange={(e) => setCitySearch(e.target.value)}
              allowClear
              style={{ marginBottom: 8 }}
            />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {/* "All" pill */}
              <button
                onClick={() => setSelectedCity("all")}
                style={{
                  padding: "4px 12px",
                  borderRadius: 99,
                  border:
                    selectedCity === "all"
                      ? `1.5px solid ${PURPLE}`
                      : "0.5px solid #e2e2e2",
                  background:
                    selectedCity === "all" ? PURPLE_LIGHT : "#fafafa",
                  color:
                    selectedCity === "all" ? PURPLE_DARK : "#555",
                  fontSize: 12,
                  fontWeight: selectedCity === "all" ? 500 : 400,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                All locations
              </button>

              {filteredCities.map((city) => {
                const active = selectedCity === city;
                return (
                  <button
                    key={city}
                    onClick={() => setSelectedCity(city)}
                    style={{
                      padding: "4px 12px",
                      borderRadius: 99,
                      border: active
                        ? `1.5px solid ${PURPLE}`
                        : "0.5px solid #e2e2e2",
                      background: active ? PURPLE_LIGHT : "#fafafa",
                      color: active ? PURPLE_DARK : "#555",
                      fontSize: 12,
                      fontWeight: active ? 500 : 400,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {city}
                  </button>
                );
              })}

              {cities.length === 0 && (
                <span style={{ fontSize: 12, color: "#aaa" }}>
                  No cities available
                </span>
              )}
            </div>
          </div>
        )}

        {extraContent}

        {/* Summary chip */}
        <div
          style={{
            padding: "9px 14px",
            background: PURPLE_LIGHT,
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span style={{ fontSize: 15 }}>📅</span>
          <span style={{ fontSize: 13, color: PURPLE_DARK, fontWeight: 500 }}>
            {summaryLabel}
          </span>
          {showLocation && selectedCity !== "all" && (
            <span
              style={{
                marginLeft: "auto",
                fontSize: 12,
                color: PURPLE,
                fontWeight: 500,
              }}
            >
              📍 {selectedCity}
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onCancel}
            style={{
              flex: 1,
              padding: "9px 0",
              borderRadius: 8,
              border: "0.5px solid #e2e2e2",
              background: "#fafafa",
              fontSize: 13,
              fontWeight: 500,
              color: "#888",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            style={{
              flex: 2,
              padding: "9px 0",
              borderRadius: 8,
              border: "none",
              background: PURPLE,
              color: "#fff",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            {formatIcon} Export as {formatLabel}
          </button>
        </div>
      </Space>
    </Modal>
  );
};

export default ExportDateModal;
