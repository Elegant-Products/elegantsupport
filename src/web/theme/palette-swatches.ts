import { useTranslation } from "react-i18next";
import type { AccentTheme } from "../../shared/types";
import type { Swatch } from "../components/swatch-group";
import { accentThemes } from "./theme";

/** One swatch per palette colour, named for screen readers and the tooltip. For an agent's accent and the workspace's brand colour. */
export function usePaletteSwatches(): Swatch<AccentTheme>[] {
  const { t } = useTranslation("appearance");
  const swatches: Swatch<AccentTheme>[] = [];
  for (const theme of accentThemes) {
    swatches.push({ value: theme, label: t(`themes.${theme}`), color: `var(--es-${theme})` });
  }
  return swatches;
}
