import { theme } from "antd";
import { getThemeTokens } from "./tokens";
import { buildAntComponents } from "./components";

export function buildAntTheme(mode) {
  const isDark = mode === "dark";
  const { antd: tokens } = getThemeTokens(mode);

  return {
    algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: tokens,
    components: buildAntComponents(mode),
  };
}

/** @deprecated Use buildAntTheme */
export const getAntTheme = buildAntTheme;
