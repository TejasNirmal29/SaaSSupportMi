import { CSS_VAR_MAP, getThemeTokens } from "./tokens";

/** Apply all CSS custom properties for the active theme on :root */
export function applyThemeCssVariables(mode) {
  if (typeof document === "undefined") return;

  const { css } = getThemeTokens(mode);
  const root = document.documentElement;

  Object.entries(CSS_VAR_MAP).forEach(([key, varName]) => {
    if (css[key] !== undefined) {
      root.style.setProperty(varName, css[key]);
    }
  });
}

export function getAuthPageStyle(mode) {
  const { css } = getThemeTokens(mode);
  return {
    background: `radial-gradient(circle at 50% 0%, ${css.authGradientStart} 0%, ${css.authGradientEnd} 100%)`,
    loginCard: {
      background: css.loginCardBg,
      borderRadius: 20,
      boxShadow: "0 24px 48px rgba(0,0,0,0.3)",
    },
    input: {
      borderRadius: 10,
      backgroundColor: css.inputBg,
    },
    primaryButton: {
      background: css.primary,
      borderColor: css.primary,
      borderRadius: 10,
    },
  };
}
