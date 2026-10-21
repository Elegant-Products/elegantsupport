import { useTranslation } from "react-i18next";
import type { AccentTheme, AgentPreferences, ColorScheme } from "../../../shared/types";
import { PageHeader, Panel } from "../../components/layout";
import { SwatchGroup, type Swatch } from "../../components/swatch-group";
import { Segmented } from "../../components/toggles";
import { InlineMessage, SectionError, Skeleton } from "../../components/states";
import { accentThemes } from "../../theme/theme";
import { useAppearance } from "../../theme/use-appearance";

/** Settings → You → Appearance: the agent's own accent colour and light or dark mode. */
export function AppearanceSettings() {
  const { t } = useTranslation("appearance");
  const { appearance, isPending, isError, isFetching, retry, change, saveFailed } = useAppearance();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} description={t("description")} />
      <Panel title={t("colours")} description={t("coloursHint")}>
        {isPending ? <AppearanceSkeleton /> : null}
        {isError ? <SectionError what={t("title")} onRetry={retry} retrying={isFetching} /> : null}
        {appearance ? <AppearanceForm appearance={appearance} onChange={change} /> : null}
        {saveFailed ? <InlineMessage tone="error">{t("saveFailed")}</InlineMessage> : null}
      </Panel>
    </div>
  );
}

function AppearanceForm({ appearance, onChange }: { appearance: AgentPreferences; onChange: (next: AgentPreferences) => void }) {
  const { t } = useTranslation("appearance");
  const swatches = useAccentSwatches();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <SwatchGroup label={t("accent")} value={appearance.accent} swatches={swatches} onChange={(accent) => onChange({ ...appearance, accent })} />
        <p className="text-[13px] text-muted">{t("accentHint")}</p>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-ink">{t("mode")}</span>
        <Segmented<ColorScheme>
          label={t("mode")}
          value={appearance.scheme}
          onChange={(scheme) => onChange({ ...appearance, scheme })}
          options={[
            { value: "light", label: t("light") },
            { value: "dark", label: t("dark") },
            { value: "system", label: t("system") },
          ]}
        />
        <p className="text-[13px] text-muted">{t("systemHint")}</p>
      </div>
    </div>
  );
}

/** One swatch per palette colour, named for screen readers and the tooltip. */
function useAccentSwatches(): Swatch<AccentTheme>[] {
  const { t } = useTranslation("appearance");
  const swatches: Swatch<AccentTheme>[] = [];
  for (const theme of accentThemes) {
    swatches.push({ value: theme, label: t(`themes.${theme}`), color: `var(--es-${theme})` });
  }
  return swatches;
}

function AppearanceSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-32" />
      <div className="flex flex-wrap gap-3">
        {accentThemes.map((theme) => (
          <Skeleton key={theme} className="size-9 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-8 w-64" />
    </div>
  );
}
