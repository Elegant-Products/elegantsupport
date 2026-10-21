import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Workspace } from "../../../shared/types";
import { useUpdateWorkspace, useWorkspace } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { Select, type SelectOption } from "../../components/select";
import { LoadingCard, Panel } from "../../components/layout";
import { SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors, isValidUrl } from "../../lib/validation";
import { FormFooter } from "./settings-parts";
import { SectionPage } from "../../components/section-layout";

type WorkspaceValues = Pick<Workspace, "name" | "helpCentreName" | "helpCentreUrl" | "defaultLanguage" | "timezone">;
type WorkspaceField = keyof WorkspaceValues;
type WorkspaceErrors = Partial<Record<WorkspaceField, string>>;

/** In the order the fields appear on screen, so the first error gets the focus. */
const FIELD_IDS: Record<WorkspaceField, string> = {
  name: "workspace-name",
  helpCentreName: "workspace-help-centre-name",
  helpCentreUrl: "workspace-help-centre-url",
  defaultLanguage: "workspace-language",
  timezone: "workspace-timezone",
};
const FIELDS = Object.keys(FIELD_IDS) as WorkspaceField[];

const LANGUAGES = ["en"];

const TIMEZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Africa/Cairo",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

export function WorkspaceSettings() {
  const { t } = useTranslation("settings");
  const workspace = useWorkspace();

  return (
    <SectionPage title={t("nav.workspace")} description={t("workspace.description")}>
      {workspace.isPending ? <LoadingCard rows={5} /> : null}
      {workspace.isError ? <SectionError what={t("workspace.what")} onRetry={() => void workspace.refetch()} retrying={workspace.isFetching} /> : null}
      {workspace.data ? <WorkspaceForm workspace={workspace.data} /> : null}
    </SectionPage>
  );
}

function WorkspaceForm({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const updateWorkspace = useUpdateWorkspace();
  const [values, setValues] = useState<WorkspaceValues>({
    name: workspace.name,
    helpCentreName: workspace.helpCentreName,
    helpCentreUrl: workspace.helpCentreUrl,
    defaultLanguage: workspace.defaultLanguage,
    timezone: workspace.timezone,
  });
  const [errors, setErrors] = useState<WorkspaceErrors>({});

  function findError(field: WorkspaceField, value: string): string | undefined {
    if (field === "name" && value.trim() === "") {
      return t("workspace.nameRequired");
    }
    if (field === "helpCentreUrl" && value.trim() !== "" && !isValidUrl(value)) {
      return t("workspace.helpCentreUrlInvalid");
    }
    return undefined;
  }

  function changeValue(field: WorkspaceField, value: string) {
    setValues({ ...values, [field]: value });
    setErrors({ ...errors, [field]: undefined });
  }

  function checkField(field: WorkspaceField) {
    setErrors({ ...errors, [field]: findError(field, values[field]) });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: WorkspaceErrors = {};
    for (const field of FIELDS) {
      nextErrors[field] = findError(field, values[field]);
    }
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      focusFirstError(FIELD_IDS, nextErrors);
      return;
    }
    const patch: WorkspaceValues = {
      name: values.name.trim(),
      helpCentreName: values.helpCentreName.trim(),
      helpCentreUrl: values.helpCentreUrl.trim(),
      defaultLanguage: values.defaultLanguage,
      timezone: values.timezone,
    };
    updateWorkspace.mutate(patch, { onSuccess: () => showToast(t("workspace.saved")) });
  }

  const languageOptions: SelectOption[] = LANGUAGES.map((language) => ({ value: language, label: t(`workspace.languages.${language}`) }));
  const timezoneOptions = buildTimezoneOptions();

  function buildTimezoneOptions(): SelectOption[] {
    const options: SelectOption[] = TIMEZONES.map((zone) => ({ value: zone, label: t(`workspace.timezones.${zone}`) }));
    const isListed = TIMEZONES.includes(workspace.timezone);
    if (!isListed) {
      options.push({ value: workspace.timezone, label: workspace.timezone });
    }
    return options;
  }

  const saveError = updateWorkspace.isError ? errorMessage(updateWorkspace.error, t("common:states.saveFailed")) : null;

  return (
    <form noValidate onSubmit={submit}>
      <Panel>
        <TextInput
          id={FIELD_IDS.name}
          label={t("workspace.name")}
          required
          value={values.name}
          error={errors.name}
          onChange={(event) => changeValue("name", event.target.value)}
          onBlur={() => checkField("name")}
        />
        <TextInput
          id={FIELD_IDS.helpCentreName}
          label={t("workspace.helpCentreName")}
          hint={t("workspace.helpCentreNameHint")}
          value={values.helpCentreName}
          onChange={(event) => changeValue("helpCentreName", event.target.value)}
        />
        <TextInput
          id={FIELD_IDS.helpCentreUrl}
          type="url"
          label={t("workspace.helpCentreUrl")}
          hint={t("workspace.helpCentreUrlHint")}
          placeholder={t("workspace.helpCentreUrlPlaceholder")}
          value={values.helpCentreUrl}
          error={errors.helpCentreUrl}
          onChange={(event) => changeValue("helpCentreUrl", event.target.value)}
          onBlur={() => checkField("helpCentreUrl")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id={FIELD_IDS.defaultLanguage}
            label={t("workspace.language")}
            hint={t("workspace.languageHint")}
            options={languageOptions}
            value={values.defaultLanguage}
            onChange={(value) => changeValue("defaultLanguage", value)}
          />
          <Select
            id={FIELD_IDS.timezone}
            label={t("workspace.timezone")}
            options={timezoneOptions}
            value={values.timezone}
            onChange={(value) => changeValue("timezone", value)}
          />
        </div>
        <FormFooter error={saveError}>
          <Button type="submit" variant="primary" loading={updateWorkspace.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
      </Panel>
    </form>
  );
}
