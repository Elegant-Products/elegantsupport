import { useTranslation } from "react-i18next";
import { Moon, Sun } from "lucide-react";
import { IconButton } from "../components/button";
import { Skeleton } from "../components/states";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { useAppearance } from "../theme/use-appearance";

/**
 * The top bar's light/dark switch: a moon in light mode, a sun in dark mode.
 * It changes the agent's own appearance setting, so Settings → Appearance
 * always agrees. Under "Match system" it picks the opposite of what shows now.
 */
export function ThemeSwitch() {
  const { t } = useTranslation("appearance");
  const { shownScheme, toggleScheme } = useAppearance();

  if (!shownScheme) {
    return <Skeleton className="size-control-sm rounded-control" />;
  }

  if (shownScheme === "dark") {
    return (
      <IconButton label={t("switch.toLight")} size="small" onClick={toggleScheme}>
        <Sun className="size-4" aria-hidden="true" />
        <ShortcutHint actionId="global.toggleTheme" />
      </IconButton>
    );
  }
  return (
    <IconButton label={t("switch.toDark")} size="small" onClick={toggleScheme}>
      <Moon className="size-4" aria-hidden="true" />
      <ShortcutHint actionId="global.toggleTheme" />
    </IconButton>
  );
}
