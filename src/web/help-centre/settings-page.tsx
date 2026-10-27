import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { HELP_CENTRE_INTRO_MAX_LENGTH, HELP_CENTRE_TITLE_MAX_LENGTH, PREVIEW_LINK_MINUTES } from "../../shared/help-centre";
import type { HelpCentreSettings, Id } from "../../shared/types";
import type { HelpCentreSettingsInput } from "../api";
import { useKbCategories } from "../api/queries";
import { Button } from "../components/button";
import { Textarea, TextInput } from "../components/fields";
import { CopyField, LoadingCard, Panel } from "../components/layout";
import { useLeaveGuard, valuesDiffer } from "../components/leave-guard";
import { SectionPage } from "../components/section-layout";
import { SectionError, Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { Checkbox, Switch } from "../components/toggles";
import { ExtensionSlot } from "../extensions";
import { errorMessage, focusField } from "../lib/validation";
import { FormFooter } from "../screens/settings/settings-parts";
import { HelpCentrePreviewButton } from "./preview-button";

import { useHelpCentreSettings, useSaveHelpCentreSettings } from "./queries";

const TITLE_FIELD_ID = "help-centre-title";

/**
 * Settings → Help centre: turn the public help centre on or off, its title
 * and intro, which collections customers see, and the Contact us button.
 */
export function HelpCentreSettingsPage() {
  const { t } = useTranslation("helpCentre");
  const settings = useHelpCentreSettings();

  return (
    <SectionPage title={t("settings.nav")} description={t("settings.description")}>
      {settings.isPending ? <LoadingCard rows={6} /> : null}
      {settings.isError ? <SectionError what={t("settings.nav")} onRetry={() => void settings.refetch()} retrying={settings.isFetching} /> : null}
      {settings.data ? <HelpCentreForm saved={settings.data} /> : null}
    </SectionPage>
  );
}

function editableFrom(settings: HelpCentreSettings): HelpCentreSettingsInput {
  return {
    enabled: settings.enabled,
    title: settings.title,
    intro: settings.intro,
    publicCategoryIds: settings.publicCategoryIds,
    contactUs: settings.contactUs,
  };
}

type ChangeSetting = <Key extends keyof HelpCentreSettingsInput>(key: Key, value: HelpCentreSettingsInput[Key]) => void;

function HelpCentreForm({ saved }: { saved: HelpCentreSettings }) {
  const { t } = useTranslation("helpCentre");
  const { showToast } = useToast();
  const saveSettings = useSaveHelpCentreSettings();
  const [values, setValues] = useState<HelpCentreSettingsInput>(() => editableFrom(saved));
  const [titleError, setTitleError] = useState<string | null>(null);

  function valuesToSave(): HelpCentreSettingsInput {
    return { ...values, title: values.title.trim(), intro: values.intro.trim() };
  }

  const isDirty = valuesDiffer(valuesToSave(), editableFrom(saved));
  const { leaveDialog } = useLeaveGuard(isDirty);

  const change: ChangeSetting = (key, value) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  function findTitleError(title: string): string | null {
    if (title.trim() === "") {
      return t("settings.home.titleRequired");
    }
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = findTitleError(values.title);
    setTitleError(problem);
    if (problem) {
      focusField(TITLE_FIELD_ID);
      return;
    }
    saveSettings.mutate(valuesToSave(), { onSuccess: () => showToast(t("settings.saved")) });
  }

  const saveError = errorMessage(saveSettings.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Panel title={t("settings.site.title")} description={t("settings.site.description")}>
        <Switch
          checked={values.enabled}
          onChange={(value) => change("enabled", value)}
          label={t("settings.site.enabled")}
          description={t("settings.site.enabledHint")}
        />
        <div className="flex flex-col gap-2">
          <CopyField label={t("settings.site.address")} value={saved.url} />
          <p className="text-[13px] text-muted">{t("settings.site.addressHint")}</p>
          <ExtensionSlot name="settings.helpCentre.address" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HelpCentrePreviewButton />
          <p className="text-[13px] text-muted">{t("settings.site.previewHint", { minutes: PREVIEW_LINK_MINUTES })}</p>
        </div>
      </Panel>

      <Panel title={t("settings.home.title")} description={t("settings.home.description")}>
        <TextInput
          id={TITLE_FIELD_ID}
          label={t("settings.home.titleLabel")}
          hint={t("settings.home.titleHint")}
          required
          maxLength={HELP_CENTRE_TITLE_MAX_LENGTH}
          value={values.title}
          error={titleError}
          onChange={(event) => {
            change("title", event.target.value);
            setTitleError(null);
          }}
          onBlur={() => setTitleError(findTitleError(values.title))}
        />
        <Textarea
          label={t("settings.home.intro")}
          hint={t("settings.home.introHint")}
          maxLength={HELP_CENTRE_INTRO_MAX_LENGTH}
          rows={2}
          value={values.intro}
          onChange={(event) => change("intro", event.target.value)}
        />
      </Panel>

      <CollectionsPanel selectedIds={values.publicCategoryIds} onChange={(ids) => change("publicCategoryIds", ids)} />

      <Panel title={t("settings.contact.title")} description={t("settings.contact.description")}>
        <Switch
          checked={values.contactUs}
          onChange={(value) => change("contactUs", value)}
          label={t("settings.contact.enabled")}
          description={t("settings.contact.enabledHint")}
        />
      </Panel>

      <FormFooter error={saveError} unsaved={isDirty}>
        <Button type="submit" variant="primary" loading={saveSettings.isPending}>
          {t("common:actions.save")}
        </Button>
      </FormFooter>
      {leaveDialog}
    </form>
  );
}

/** Adds or removes one id, keeping the order the categories are listed in. */
function toggleId(ids: Id[], id: Id, include: boolean): Id[] {
  const next: Id[] = [];
  for (const existing of ids) {
    if (existing !== id) {
      next.push(existing);
    }
  }
  if (include) {
    next.push(id);
  }
  return next;
}

/** Which knowledge base categories customers can see. Loads and fails on its own. */
function CollectionsPanel({ selectedIds, onChange }: { selectedIds: Id[]; onChange: (ids: Id[]) => void }) {
  const { t } = useTranslation("helpCentre");
  const categories = useKbCategories();

  return (
    <Panel title={t("settings.collections.title")} description={t("settings.collections.description")}>
      {categories.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-5 w-52" />
        </div>
      ) : null}
      {categories.isError ? (
        <SectionError what={t("settings.collections.title")} onRetry={() => void categories.refetch()} retrying={categories.isFetching} />
      ) : null}
      {categories.data && categories.data.length === 0 ? <p className="text-[13px] text-muted">{t("settings.collections.empty")}</p> : null}
      {categories.data && categories.data.length > 0 ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">{t("settings.collections.title")}</legend>
          {categories.data.map((category) => (
            <Checkbox
              key={category.id}
              checked={selectedIds.includes(category.id)}
              onChange={(checked) => onChange(toggleId(selectedIds, category.id, checked))}
              label={category.name}
              description={t("settings.collections.count", { count: category.articleCount })}
            />
          ))}
        </fieldset>
      ) : null}
    </Panel>
  );
}
