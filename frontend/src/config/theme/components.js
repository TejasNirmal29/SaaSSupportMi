import { BRAND, getThemeTokens } from "./tokens";

/**
 * Ant Design component-level tokens — derived from semantic palette only.
 * Keeps light & dark structurally identical; values come from tokens.js.
 */
export function buildAntComponents(mode) {
  const { antd: tokens, css } = getThemeTokens(mode);
  const isDark = mode === "dark";
  const primary = tokens.colorPrimary;

  return {
    Layout: {
      siderBg: tokens.colorBgContainer,
      headerBg: tokens.colorBgContainer,
      bodyBg: tokens.colorBgLayout,
      triggerBg: isDark ? tokens.colorBgElevated : css.surfaceMuted,
    },
    Menu: {
      itemBorderRadius: 8,
      itemSelectedColor: primary,
      itemSelectedBg: css.accentSelected,
      itemHoverBg: css.primarySoft,
    },
    Card: {
      colorBgContainer: tokens.colorBgContainer,
      colorBorderSecondary: tokens.colorBorderSecondary,
    },
    Table: {
      colorBgContainer: tokens.colorBgContainer,
      headerBg: css.tableHeaderBg,
      headerColor: css.textSecondary,
      rowHoverBg: css.tableRowHover,
      borderColor: tokens.colorBorder,
      headerSplitColor: tokens.colorBorder,
      headerBorderRadius: 12,
      colorText: tokens.colorText,
      colorTextHeading: css.textPrimary,
    },
    Input: {
      colorBgContainer: css.inputBg,
      activeBorderColor: primary,
      hoverBorderColor: css.accentBorder,
      colorBorder: tokens.colorBorder,
      colorTextPlaceholder: css.textMuted,
      activeShadow: `0 0 0 2px ${css.accentFocusRing}`,
    },
    Select: {
      colorBgContainer: css.inputBg,
      colorBgElevated: tokens.colorBgElevated,
      optionSelectedBg: css.accentSelected,
      optionActiveBg: css.primarySoft,
      colorBorder: tokens.colorBorder,
    },
    DatePicker: {
      colorBgContainer: css.inputBg,
      colorBgElevated: tokens.colorBgElevated,
      activeBorderColor: primary,
      hoverBorderColor: css.accentBorder,
    },
    Pagination: {
      colorBgContainer: tokens.colorBgElevated,
      itemActiveBg: css.accentSelected,
    },
    Modal: {
      contentBg: tokens.colorBgContainer,
      headerBg: tokens.colorBgContainer,
    },
    Drawer: {
      colorBgElevated: tokens.colorBgContainer,
    },
    Tabs: {
      inkBarColor: primary,
      itemSelectedColor: primary,
      itemHoverColor: isDark ? BRAND.PRIMARY_ON_DARK : BRAND.PRIMARY_HOVER,
    },
    Button: {
      primaryShadow: `0 4px 12px ${css.accentFocusRing}`,
      defaultBg: css.inputBg,
      defaultBorderColor: tokens.colorBorder,
    },
    Segmented: {
      itemSelectedBg: isDark ? tokens.colorBgElevated : tokens.colorBgContainer,
      trackBg: css.surfaceMuted,
    },
    Tag: {
      defaultBg: css.surfaceMuted,
      defaultColor: css.textSecondary,
    },
    Alert: {
      colorInfoBg: css.primarySoft,
      colorInfoBorder: css.accentBorder,
    },
  };
}
