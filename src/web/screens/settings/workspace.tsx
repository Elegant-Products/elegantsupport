import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Workspace } from "../../../shared/types";
import { useUpdateWorkspace, useWorkspace } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { Select, type SelectOption } from "../../components/select";
import { LoadingCard, Panel } from "../../components/layout";
import { useLeaveGuard, valuesDiffer } from "../../components/leave-guard";
import { SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { FormFooter } from "./settings-parts";
import { SectionPage } from "../../components/section-layout";
import { timezoneOptions } from "./timezone-options";
import { ExtensionSlot } from "../../extensions";

type WorkspaceValues = Pick<Workspace, "name" | "defaultLanguage" | "timezone">;
type WorkspaceField = keyof WorkspaceValues;
type WorkspaceErrors = Partial<Record<WorkspaceField, string>>;

/** In the order the fields appear on screen, so the first error gets the focus. */
const FIELD_IDS: Record<WorkspaceField, string> = {
  name: "workspace-name",
  defaultLanguage: "workspace-language",
  timezone: "workspace-timezone",
};
const FIELDS = Object.keys(FIELD_IDS) as WorkspaceField[];

const LANGUAGES = ["en"];

export function WorkspaceSettings() {
  const { t } = useTranslation("settings");
  const workspace = useWorkspace();

  return (
    <SectionPage title={t("nav.workspace")} description={t("workspace.description")}>
      {workspace.isPending ? <LoadingCard rows={5} /> : null}
      {workspace.isError ? <SectionError what={t("workspace.what")} onRetry={() => void workspace.refetch()} retrying={workspace.isFetching} /> : null}
      {workspace.data ? <WorkspaceForm workspace={workspace.data} /> : null}
      {workspace.data ? <ExtensionSlot name="settings.workspace.end" workspace={workspace.data} /> : null}
    </SectionPage>
  );
}

function valuesFrom(workspace: Workspace): WorkspaceValues {
  return { name: workspace.name, defaultLanguage: workspace.defaultLanguage, timezone: workspace.timezone };
}

function WorkspaceForm({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const updateWorkspace = useUpdateWorkspace();
  const [values, setValues] = useState<WorkspaceValues>(() => valuesFrom(workspace));
  const [errors, setErrors] = useState<WorkspaceErrors>({});

  function valuesToSave(): WorkspaceValues {
    return { ...values, name: values.name.trim() };
  }

  const isDirty = valuesDiffer(valuesToSave(), valuesFrom(workspace));
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findError(field: WorkspaceField, value: string): string | undefined {
    if (field === "name" && value.trim() === "") {
      return t("workspace.nameRequired");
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
    updateWorkspace.mutate(valuesToSave(), { onSuccess: () => showToast(t("workspace.saved")) });
  }

  const languageOptions: SelectOption[] = LANGUAGES.map((language) => ({ value: language, label: t(`workspace.languages.${language}`) }));
  const timezoneChoices = timezoneOptions(t, workspace.timezone);

  const saveError = errorMessage(updateWorkspace.error, t("common:states.saveFailed"));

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
        <div className="grid gap-4 @lg:grid-cols-2">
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
            options={timezoneChoices}
            value={values.timezone}
            onChange={(value) => changeValue("timezone", value)}
          />
        </div>
        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={updateWorkspace.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
      </Panel>
      {leaveDialog}
    </form>
  );
}
