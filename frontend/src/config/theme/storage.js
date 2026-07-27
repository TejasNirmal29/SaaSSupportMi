export const THEME_STORAGE_KEY = "crmmi-theme-mode";

export const THEME_MODES = ["light", "dark", "system"];

/** When false, theme picker is hidden and the app stays on light mode. */
export const THEME_SWITCHER_ENABLED = false;

export const DEFAULT_THEME_MODE = "light";

export function getSystemTheme() {
  if (typeof window === "undefined") return DEFAULT_THEME_MODE;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function getStoredThemeMode() {
  if (!THEME_SWITCHER_ENABLED) return DEFAULT_THEME_MODE;
  if (typeof window === "undefined") return DEFAULT_THEME_MODE;
  return localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME_MODE;
}

export function resolveThemeMode(mode) {
  if (!THEME_SWITCHER_ENABLED) return DEFAULT_THEME_MODE;
  return mode === "system" ? getSystemTheme() : mode;
}

/** Bootstrap theme before React hydrates (see index.html) */
export function bootstrapTheme() {
  const stored = getStoredThemeMode();
  const resolved = resolveThemeMode(stored);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}
