import { Button, Dropdown, Space } from "antd";
import { MoreOutlined } from "@ant-design/icons";

function actionAriaLabel(action) {
  if (typeof action.label === "string") return action.label;
  return action.key;
}

/**
 * ≤2 actions → inline buttons; >2 → More (⋯) dropdown.
 * Touch-friendly min size for icon/menu triggers.
 */
export default function RowActions({ actions = [] }) {
  if (!actions.length) return null;

  const touchStyle = { minWidth: 44, minHeight: 36 };

  if (actions.length <= 2) {
    return (
      <Space wrap size="small">
        {actions.map((action) => (
          <Button
            key={action.key}
            size="middle"
            type={action.type}
            danger={action.danger}
            icon={action.icon}
            loading={action.loading}
            style={touchStyle}
            onClick={(e) => {
              e.stopPropagation();
              action.onClick?.();
            }}
            aria-label={actionAriaLabel(action)}
          >
            {action.label}
          </Button>
        ))}
      </Space>
    );
  }

  const menuItems = actions.map((action) => ({
    key: action.key,
    label: action.label,
    icon: action.icon,
    danger: action.danger,
    onClick: ({ domEvent }) => {
      domEvent?.stopPropagation?.();
      action.onClick?.();
    },
  }));

  return (
    <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
      <Button
        size="middle"
        icon={<MoreOutlined />}
        aria-label="Row actions"
        style={touchStyle}
        onClick={(e) => e.stopPropagation()}
      />
    </Dropdown>
  );
}

