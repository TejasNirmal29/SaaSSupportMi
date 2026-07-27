/**
 * crmMI design tokens — single source of truth for light & dark.
 * Brand accent is burgundy/wine (#701a40). Surfaces are neutral slate.
 */

/** Core brand — burgundy, not pink */
export const BRAND = {
  PRIMARY: "#701a40",
  PRIMARY_HOVER: "#8b2450",
  PRIMARY_ACTIVE: "#5c1534",
  PRIMARY_ON_DARK: "#c4728f",
  DARK: "#2d0a1a",
  GOLD: "#f5b041",
  FOREGROUND: "#171717",
  BACKGROUND: "#ffffff",
};

/** Convenience alias — use instead of local `const BRAND = "#..."` */
export const BRAND_PRIMARY = BRAND.PRIMARY;
export const BRAND_LIGHT = "#f9f0f4";

export const STATUS = {
  SUCCESS: "#059669",
  SUCCESS_DARK: "#34d399",
  ERROR: "#dc2626",
  ERROR_DARK: "#f87171",
  WARNING: BRAND.GOLD,
};

/** Shared interaction tints derived from brand burgundy */
export const ACCENT = {
  softLight: "rgba(112, 26, 64, 0.08)",
  softDark: "rgba(196, 114, 143, 0.14)",
  hoverBorderLight: "rgba(112, 26, 64, 0.45)",
  hoverBorderDark: "rgba(196, 114, 143, 0.40)",
  focusRingLight: "rgba(112, 26, 64, 0.18)",
  focusRingDark: "rgba(196, 114, 143, 0.22)",
  selectedLight: "rgba(112, 26, 64, 0.12)",
  selectedDark: "rgba(196, 114, 143, 0.20)",
};

/** Neutral surface scale — parallel structure for both modes */
const SURFACES = {
  light: {
    page: "#f4f5f7",
    base: "",
    container: "#ffffff",
    elevated: "#ffffff",
    muted: "#f3f4f6",
    input: "#ffffff",
    tableHeader: "#f8fafc",
    tableHover: "#f1f5f4",
    filterBar: "#ffffff",
  },
  dark: {
    page: "#0f1419",
    base: "#0f1419",
    container: "#1a1f26",
    elevated: "#242b35",
    muted: "#151a20",
    input: "#1e242c",
    tableHeader: "#1e242c",
    tableHover: "rgba(255, 255, 255, 0.04)",
    filterBar: "#1a1f26",
  },
};

const TEXT = {
  light: {
    primary: BRAND.FOREGROUND,
    secondary: "#4b5563",
    muted: "#9ca3af",
    icon: "#9ca3af",
  },
  dark: {
    primary: "#f3f4f6",
    secondary: "#9ca3af",
    muted: "#6b7280",
    icon: "#6b7280",
  },
};

const BORDERS = {
  light: {
    default: "#e5e7eb",
    subtle: "#f3f4f6",
    glass: "rgba(17, 24, 39, 0.08)",
  },
  dark: {
    default: "rgba(255, 255, 255, 0.10)",
    subtle: "rgba(255, 255, 255, 0.06)",
    glass: "rgba(255, 255, 255, 0.10)",
  },
};

function buildCssPalette(mode) {
  const s = SURFACES[mode];
  const t = TEXT[mode];
  const b = BORDERS[mode];
  const isDark = mode === "dark";

  return {
    background: isDark ? s.base : BRAND.BACKGROUND,
    foreground: t.primary,
    primary: isDark ? BRAND.PRIMARY_ON_DARK : BRAND.PRIMARY,
    primarySoft: isDark ? ACCENT.softDark : ACCENT.softLight,
    accentBorder: isDark ? ACCENT.hoverBorderDark : ACCENT.hoverBorderLight,
    accentFocusRing: isDark ? ACCENT.focusRingDark : ACCENT.focusRingLight,
    accentSelected: isDark ? ACCENT.selectedDark : ACCENT.selectedLight,
    dark: isDark ? s.page : BRAND.DARK,
    gold: BRAND.GOLD,

    pageBg: s.page,
    surface: s.container,
    surfaceElevated: s.elevated,
    surfaceMuted: s.muted,
    headerSurface: s.container,
    cardBg: s.container,
    cardBorder: b.default,
    borderColor: b.default,

    textPrimary: t.primary,
    textSecondary: t.secondary,
    textMuted: t.muted,
    iconMuted: t.icon,

    glassBg: isDark ? "rgba(26, 31, 38, 0.92)" : "rgba(255, 255, 255, 0.85)",
    glassBorder: b.glass,

    cardShadow: isDark
      ? "0 4px 20px rgba(0, 0, 0, 0.40)"
      : "0 4px 20px rgba(17, 24, 39, 0.06)",
    cardShadowHover: isDark
      ? "0 12px 28px rgba(0, 0, 0, 0.50)"
      : "0 12px 28px rgba(17, 24, 39, 0.10)",

    sidebarBg: s.container,
    headerBg: isDark ? "rgba(15, 20, 25, 0.92)" : "rgba(255, 255, 255, 0.94)",
    headerShadow: isDark
      ? "0 2px 12px rgba(0, 0, 0, 0.35)"
      : "0 2px 8px rgba(17, 24, 39, 0.06)",

    appGradientStart: isDark ? "#151a22" : "#f4f5f7",
    appGradientEnd: isDark ? "#0f1419" : "#ffffff",
    homeGradientStart: isDark ? "#1a1520" : BRAND.PRIMARY,
    homeGradientEnd: isDark ? "#0f1419" : BRAND.DARK,
    backBtnBg: isDark ? "rgba(255, 255, 255, 0.06)" : "#f3f4f6",
    inputBg: s.input,
    tableHeaderBg: s.tableHeader,
    tableRowHover: s.tableHover,
    filterBarBg: s.filterBar,

    authGradientStart: isDark ? "#1a1520" : BRAND.PRIMARY,
    authGradientEnd: isDark ? "#0f1419" : BRAND.DARK,
    loginCardBg: isDark ? "rgba(26, 31, 38, 0.97)" : "rgba(255, 255, 255, 0.98)",

    success: isDark ? STATUS.SUCCESS_DARK : STATUS.SUCCESS,
    error: isDark ? STATUS.ERROR_DARK : STATUS.ERROR,
  };
}

function buildAntdTokens(mode) {
  const css = buildCssPalette(mode);
  const isDark = mode === "dark";

  return {
    colorPrimary: isDark ? BRAND.PRIMARY_ON_DARK : BRAND.PRIMARY,
    colorInfo: isDark ? BRAND.PRIMARY_ON_DARK : BRAND.PRIMARY,
    colorSuccess: css.success,
    colorWarning: BRAND.GOLD,
    colorError: css.error,
    colorBgBase: css.pageBg,
    colorBgContainer: css.surface,
    colorBgElevated: css.surfaceElevated,
    colorBgLayout: css.pageBg,
    colorText: css.textPrimary,
    colorTextSecondary: css.textSecondary,
    colorTextTertiary: css.textMuted,
    colorTextQuaternary: css.iconMuted,
    colorBorder: css.borderColor,
    colorBorderSecondary: isDark ? BORDERS.dark.subtle : BORDERS.light.subtle,
    colorFill: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 24, 39, 0.06)",
    colorFillSecondary: isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(17, 24, 39, 0.04)",
    colorFillTertiary: isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(17, 24, 39, 0.02)",
    colorFillQuaternary: isDark ? "rgba(255, 255, 255, 0.02)" : "rgba(17, 24, 39, 0.01)",
    controlItemBgHover: css.primarySoft,
    controlItemBgActive: css.accentSelected,
    borderRadius: 10,
    fontFamily: '"Times New Roman", Times, serif',
    fontSize: 14,
    controlHeight: 40,
  };
}

/** Semantic tokens per resolved mode (light | dark) */
export const THEME_PALETTES = {
  light: {
    css: buildCssPalette("light"),
    antd: buildAntdTokens("light"),
  },
  dark: {
    css: buildCssPalette("dark"),
    antd: buildAntdTokens("dark"),
  },
};

/** Map semantic css keys → CSS custom property names */
export const CSS_VAR_MAP = {
  background: "--background",
  foreground: "--foreground",
  primary: "--primary",
  primarySoft: "--primary-soft",
  accentBorder: "--accent-border",
  accentFocusRing: "--accent-focus-ring",
  accentSelected: "--accent-selected",
  dark: "--dark",
  gold: "--gold",
  pageBg: "--page-bg",
  surface: "--surface",
  surfaceElevated: "--surface-elevated",
  surfaceMuted: "--surface-muted",
  headerSurface: "--header-surface",
  cardBg: "--card-bg",
  cardBorder: "--card-border",
  borderColor: "--border-color",
  textPrimary: "--text-primary",
  textSecondary: "--text-secondary",
  textMuted: "--text-muted",
  iconMuted: "--icon-muted",
  glassBg: "--glass-bg",
  glassBorder: "--glass-border",
  cardShadow: "--card-shadow",
  cardShadowHover: "--card-shadow-hover",
  sidebarBg: "--sidebar-bg",
  headerBg: "--header-bg",
  headerShadow: "--header-shadow",
  appGradientStart: "--app-gradient-start",
  appGradientEnd: "--app-gradient-end",
  homeGradientStart: "--home-gradient-start",
  homeGradientEnd: "--home-gradient-end",
  backBtnBg: "--back-btn-bg",
  inputBg: "--input-bg",
  tableHeaderBg: "--table-header-bg",
  tableRowHover: "--table-row-hover",
  filterBarBg: "--filter-bar-bg",
  authGradientStart: "--auth-gradient-start",
  authGradientEnd: "--auth-gradient-end",
  loginCardBg: "--login-card-bg",
  success: "--color-success",
  error: "--color-error",
};

export function getThemeTokens(mode = "light") {
  const resolved = mode === "dark" ? "dark" : "light";
  return {
    mode: resolved,
    brand: BRAND,
    css: THEME_PALETTES[resolved].css,
    antd: THEME_PALETTES[resolved].antd,
  };
}
