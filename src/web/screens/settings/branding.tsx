import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, Search } from "lucide-react";
import type { AccentTheme, Workspace } from "../../../shared/types";
import { useUpdateWorkspace, useWorkspace } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { TextInput } from "../../components/fields";
import { Card, LoadingCard } from "../../components/layout";
import { useLeaveGuard } from "../../components/leave-guard";
import { SectionError } from "../../components/states";
import { SwatchGroup, type Swatch } from "../../components/swatch-group";
import { useToast } from "../../components/toast";
import { normaliseHex, readableShade, readableWithWhiteText } from "../../lib/color";
import { tokenColor } from "../../lib/token-color";
import { errorMessage, focusField } from "../../lib/validation";
import { usePaletteSwatches } from "../../theme/palette-swatches";
import { accentThemes } from "../../theme/theme";
import { FormFooter } from "./settings-parts";
import { SectionPage } from "../../components/section-layout";
import { useHelpCentreSettings } from "../../help-centre/queries";
import { BrandingLogo } from "./branding-logo";

/**
 * Settings → Branding: the logo and colour customers see on the help
 * centre, the customer portal and the chat widget. Pick the colour from the
 * palette, or enter the exact brand colour; either way we check white text
 * stays readable.
 */
export function BrandingSettings() {
  const { t } = useTranslation("settings");
  const workspace = useWorkspace();

  return (
    <SectionPage title={t("nav.branding")} description={t("branding.description")}>
      {workspace.isPending ? <LoadingCard /> : null}
      {workspace.isError ? <SectionError what={t("nav.branding")} onRetry={() => void workspace.refetch()} retrying={workspace.isFetching} /> : null}
      {workspace.data ? (
        <div className="flex flex-col gap-6">
          <BrandingLogo workspace={workspace.data} />
          <BrandingForm workspace={workspace.data} />
        </div>
      ) : null}
    </SectionPage>
  );
}

/** The palette colour this hex belongs to, if any. */
function paletteNameFor(hex: string): AccentTheme | null {
  for (const name of accentThemes) {
    if (tokenColor(name) === hex) {
      return name;
    }
  }
  return null;
}

function BrandingForm({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const updateWorkspace = useUpdateWorkspace();
  const hexFieldId = useId();

  const [colour, setColour] = useState(workspace.brandColor);
  const [usingExactColour, setUsingExactColour] = useState(paletteNameFor(workspace.brandColor) === null);
  const [hexText, setHexText] = useState(workspace.brandColor);
  const [hexError, setHexError] = useState<string | null>(null);
  const isDirty = colour !== workspace.brandColor;
  const { leaveDialog } = useLeaveGuard(isDirty);

  const swatches = useBrandSwatches(colour, usingExactColour);
  const selectedSwatch: BrandSwatch | null = usingExactColour ? "custom" : paletteNameFor(colour);
  const readable = readableWithWhiteText(colour);

  function pickSwatch(choice: BrandSwatch) {
    if (choice === "custom") {
      setUsingExactColour(true);
      return;
    }
    const hex = tokenColor(choice);
    if (!hex) {
      return;
    }
    setColour(hex);
    setHexText(hex);
    setHexError(null);
    setUsingExactColour(false);
  }

  function typeHex(text: string) {
    setHexText(text);
    const hex = normaliseHex(text);
    if (hex) {
      setColour(hex);
      setHexError(null);
    }
  }

  function checkHex() {
    if (normaliseHex(hexText) === null) {
      setHexError(t("branding.hexInvalid"));
    }
  }

  function applyReadableShade() {
    const shade = readableShade(colour);
    setColour(shade);
    setHexText(shade);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (usingExactColour && normaliseHex(hexText) === null) {
      setHexError(t("branding.hexInvalid"));
      focusField(hexFieldId);
      return;
    }
    updateWorkspace.mutate({ brandColor: colour }, { onSuccess: () => showToast(t("branding.saved")) });
  }

  const saveError = errorMessage(updateWorkspace.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-5 p-5">
          <SwatchGroup label={t("branding.palette")} value={selectedSwatch} swatches={swatches} onChange={pickSwatch} />

          {usingExactColour ? (
            <TextInput
              id={hexFieldId}
              label={t("branding.hexLabel")}
              hint={t("branding.hexHint")}
              value={hexText}
              onChange={(event) => typeHex(event.target.value)}
              onBlur={checkHex}
              error={hexError}
              maxLength={7}
              spellCheck={false}
              fieldClassName="max-w-xs"
              trailing={<span className="mr-1.5 size-6 rounded-md border border-line" style={{ backgroundColor: colour }} aria-hidden="true" />}
            />
          ) : null}

          {readable ? null : (
            <Callout tone="warn" title={t("branding.lowContrastTitle")}>
              <div className="flex flex-col items-start gap-2">
                <p>{t("branding.lowContrastBody")}</p>
                <Button size="small" onClick={applyReadableShade}>
                  {t("branding.useReadableShade")}
                </Button>
              </div>
            </Callout>
          )}
        </div>
      </Card>

      <BrandPreview colour={colour} />

      <FormFooter error={saveError} unsaved={isDirty}>
        <Button type="submit" variant="primary" loading={updateWorkspace.isPending}>
          {t("common:actions.save")}
        </Button>
      </FormFooter>
      {leaveDialog}
    </form>
  );
}

/** A palette colour, or "custom" for an exact hex colour. */
type BrandSwatch = AccentTheme | "custom";

/** The 12 palette colours, then a + swatch for an exact colour (filled with it once chosen). */
function useBrandSwatches(colour: string, usingExactColour: boolean): Swatch<BrandSwatch>[] {
  const { t } = useTranslation("settings");
  const swatches: Swatch<BrandSwatch>[] = [...usePaletteSwatches()];
  swatches.push({
    value: "custom",
    label: t("branding.customSwatch"),
    color: usingExactColour ? colour : "transparent",
    custom: true,
  });
  return swatches;
}

/**
 * A small picture of what customers will see: the help centre header, a
 * button and the chat launcher, in the chosen colour. Not interactive.
 */
function BrandPreview({ colour }: { colour: string }) {
  const { t } = useTranslation("settings");
  // Decoration only: until the help centre's title loads, the header shows without it.
  const helpCentre = useHelpCentreSettings();
  const brand = { backgroundColor: colour };

  return (
    <Card>
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-[15px] font-semibold">{t("branding.preview")}</h2>
        <div className="relative overflow-hidden rounded-control border border-line bg-white" aria-hidden="true">
          <div className="flex flex-col gap-3 px-6 py-6 text-white" style={brand}>
            <p className="text-xs font-semibold opacity-90">{helpCentre.data?.title}</p>
            <p className="text-lg font-semibold">{t("branding.previewHeading")}</p>
            <div className="flex h-9 max-w-sm items-center gap-2 rounded-md bg-white px-3 text-[13px] text-[var(--es-graphite)]">
              <Search className="size-4" />
              {t("branding.previewSearch")}
            </div>
          </div>
          <div className="flex items-end justify-between gap-4 px-6 py-5">
            <div className="flex min-w-0 flex-col gap-2">
              <span className="h-2.5 w-48 max-w-full rounded bg-[var(--es-graphite)] opacity-15" />
              <span className="h-2.5 w-36 max-w-full rounded bg-[var(--es-graphite)] opacity-15" />
              <span className="mt-2 inline-flex h-8 w-fit items-center rounded-md px-3 text-[13px] font-medium text-white" style={brand}>
                {t("branding.previewButton")}
              </span>
            </div>
            <span className="flex size-11 items-center justify-center rounded-full text-white shadow-menu" style={brand}>
              <MessageCircle className="size-5" />
            </span>
          </div>
        </div>
        <p className="text-[13px] text-muted">{t("branding.previewHint")}</p>
      </div>
    </Card>
  );
}
