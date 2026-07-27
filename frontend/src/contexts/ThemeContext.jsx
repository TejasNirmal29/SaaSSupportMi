import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  THEME_STORAGE_KEY,
  THEME_SWITCHER_ENABLED,
  DEFAULT_THEME_MODE,
  resolveThemeMode,
  applyThemeCssVariables,
  getThemeTokens,
} from "@config/theme";

const ThemeContext = createContext(null);

function syncDomTheme(resolvedMode) {
  document.documentElement.setAttribute("data-theme", resolvedMode);
  document.documentElement.style.colorScheme = resolvedMode;
  applyThemeCssVariables(resolvedMode);
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(() => {
    if (!THEME_SWITCHER_ENABLED) return DEFAULT_THEME_MODE;
    return localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME_MODE;
  });

  const resolvedMode = resolveThemeMode(mode);
  const tokens = useMemo(() => getThemeTokens(resolvedMode), [resolvedMode]);

  useEffect(() => {
    if (!THEME_SWITCHER_ENABLED) {
      syncDomTheme(DEFAULT_THEME_MODE);
      localStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME_MODE);
      return;
    }
    syncDomTheme(resolvedMode);
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  }, [mode, resolvedMode]);

  const setMode = useCallback((next) => {
    if (!THEME_SWITCHER_ENABLED) return;
    setModeState(next);
  }, []);

  const toggleMode = useCallback(() => {
    if (!THEME_SWITCHER_ENABLED) return;
    setModeState((m) => {
      const current = resolveThemeMode(m);
      return current === "dark" ? "light" : "dark";
    });
  }, []);

  const value = useMemo(
    () => ({
      mode,
      resolvedMode,
      tokens,
      setMode,
      toggleMode,
      isDark: resolvedMode === "dark",
    }),
    [mode, resolvedMode, tokens, setMode, toggleMode],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
