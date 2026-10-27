import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AiProvider, AiSettings } from "../../../shared/types";
import type { AiSettingsInput } from "../../api";
import { useAiSettings, useSaveAiSettings } from "../../api/queries";
import { Button } from "../../components/button";
import { ChoiceGroup } from "../../components/choice-group";
import { Textarea, TextInput } from "../../components/fields";
import { Select } from "../../components/select";
import { LoadingCard, Panel } from "../../components/layout";
import { useLeaveGuard, valuesDiffer } from "../../components/leave-guard";
import { SectionError } from "../../components/states";
import { Checkbox, Switch } from "../../components/toggles";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { FormFooter } from "./settings-parts";
import { SectionPage } from "../../components/section-layout";

type AiField = "provider" | "apiKey" | "model" | "handoffMessage";
type AiErrors = Partial<Record<AiField, string>>;

/** In the order the fields appear on screen, so the first error gets the focus. */
const FIELD_IDS: Record<AiField, string> = {
  provider: "ai-provider",
  apiKey: "ai-api-key",
  model: "ai-model",
  handoffMessage: "ai-handoff-message",
};
const FIELDS = Object.keys(FIELD_IDS) as AiField[];
const PROVIDERS: AiProvider[] = ["openai", "anthropic"];
const MODES: AiSettings["mode"][] = ["draft_only", "resolve_simple"];
const HANDOFF_MAX_LENGTH = 300;

export function AiTeammateSettings() {
  const { t } = useTranslation("settings");
  const settings = useAiSettings();

  return (
    <SectionPage title={t("nav.aiTeammate")} description={t("ai.description")}>
      {settings.isPending ? <LoadingCard rows={5} /> : null}
      {settings.isError ? <SectionError what={t("ai.what")} onRetry={() => void settings.refetch()} retrying={settings.isFetching} /> : null}
      {settings.data ? <AiSettingsForm settings={settings.data} /> : null}
    </SectionPage>
  );
}

function AiSettingsForm({ settings }: { settings: AiSettings }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const saveSettings = useSaveAiSettings();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [provider, setProvider] = useState<AiProvider>(settings.provider);
  const [model, setModel] = useState(settings.model);
  const [mode, setMode] = useState(settings.mode);
  const [useKnowledgeBase, setUseKnowledgeBase] = useState(settings.useKnowledgeBase);
  const [handoffMessage, setHandoffMessage] = useState(settings.handoffMessage);
  const [apiKey, setApiKey] = useState("");
  const [replacingKey, setReplacingKey] = useState(false);
  const [errors, setErrors] = useState<AiErrors>({});

  // A saved key only works for the provider it was saved with.
  const hasSavedKey = settings.keyHint !== null && provider === settings.provider;
  const showKeyField = !hasSavedKey || replacingKey;
  const showHandoff = mode === "resolve_simple";

  /** What Save sends, apart from a new key. */
  function valuesToSave(): AiSettingsInput {
    return { enabled, provider, model: model.trim(), mode, useKnowledgeBase, handoffMessage: handoffMessage.trim() };
  }

  const savedValues: AiSettingsInput = {
    enabled: settings.enabled,
    provider: settings.provider,
    model: settings.model,
    mode: settings.mode,
    useKnowledgeBase: settings.useKnowledgeBase,
    handoffMessage: settings.handoffMessage,
  };
  const isDirty = valuesDiffer(valuesToSave(), savedValues) || apiKey.trim() !== "";
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findError(field: AiField): string | undefined {
    if (field === "apiKey" && enabled && !hasSavedKey && apiKey.trim() === "") {
      return t("ai.connection.apiKeyRequired");
    }
    if (field === "model" && model.trim() === "") {
      return t("ai.connection.modelRequired");
    }
    if (field === "handoffMessage" && showHandoff && handoffMessage.trim() === "") {
      return t("ai.behaviour.handoffRequired");
    }
    return undefined;
  }

  function clearError(field: AiField) {
    setErrors({ ...errors, [field]: undefined });
  }

  function checkField(field: AiField) {
    setErrors({ ...errors, [field]: findError(field) });
  }

  function changeProvider(value: string) {
    setProvider(value as AiProvider);
    clearError("apiKey");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: AiErrors = {};
    for (const field of FIELDS) {
      nextErrors[field] = findError(field);
    }
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      focusFirstError(FIELD_IDS, nextErrors);
      return;
    }
    const input = valuesToSave();
    if (showKeyField && apiKey.trim() !== "") {
      input.apiKey = apiKey.trim();
    }
    saveSettings.mutate(input, {
      onSuccess: () => {
        setApiKey("");
        setReplacingKey(false);
        showToast(t("ai.saved"));
      },
    });
  }

  function providerChangedHint(): string {
    const savedKeyBelongsToOtherProvider = settings.keyHint !== null && provider !== settings.provider;
    if (savedKeyBelongsToOtherProvider) {
      return t("ai.connection.apiKeyProviderChanged", { provider: t(`ai.connection.providers.${provider}`) });
    }
    return t("ai.connection.apiKeyHint");
  }

  const providerOptions = PROVIDERS.map((value) => ({ value, label: t(`ai.connection.providers.${value}`) }));
  const modeOptions = MODES.map((value) => ({ value, label: t(`ai.behaviour.modes.${value}`) }));
  const saveError = errorMessage(saveSettings.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Panel>
        <Switch label={t("ai.enable")} description={t("ai.enableDescription")} checked={enabled} onChange={setEnabled} />
        <p className="text-[13px] text-muted">{t("ai.billingNote")}</p>
      </Panel>

      <Panel title={t("ai.connection.title")}>
        <Select
          id={FIELD_IDS.provider}
          label={t("ai.connection.provider")}
          options={providerOptions}
          value={provider}
          onChange={(value) => changeProvider(value)}
        />
        {showKeyField ? (
          <ApiKeyField
            value={apiKey}
            error={errors.apiKey}
            hint={providerChangedHint()}
            canKeepSavedKey={hasSavedKey}
            focusOnMount={replacingKey}
            onChange={(value) => {
              setApiKey(value);
              clearError("apiKey");
            }}
            onBlur={() => checkField("apiKey")}
            onKeepSavedKey={() => {
              setReplacingKey(false);
              setApiKey("");
              clearError("apiKey");
            }}
          />
        ) : (
          <SavedKey hint={settings.keyHint ?? ""} onReplace={() => setReplacingKey(true)} />
        )}
        <TextInput
          id={FIELD_IDS.model}
          label={t("ai.connection.model")}
          hint={t("ai.connection.modelHint")}
          required
          value={model}
          error={errors.model}
          onChange={(event) => {
            setModel(event.target.value);
            clearError("model");
          }}
          onBlur={() => checkField("model")}
        />
      </Panel>

      <Panel title={t("ai.behaviour.title")}>
        <ChoiceGroup label={t("ai.behaviour.mode")} value={mode} options={modeOptions} onChange={setMode} />
        <Checkbox checked={useKnowledgeBase} onChange={setUseKnowledgeBase} label={t("ai.behaviour.useKnowledgeBase")} />
        {showHandoff ? (
          <Textarea
            id={FIELD_IDS.handoffMessage}
            label={t("ai.behaviour.handoff")}
            hint={t("ai.behaviour.handoffHint")}
            required
            rows={3}
            maxLength={HANDOFF_MAX_LENGTH}
            value={handoffMessage}
            error={errors.handoffMessage}
            onChange={(event) => {
              setHandoffMessage(event.target.value);
              clearError("handoffMessage");
            }}
            onBlur={() => checkField("handoffMessage")}
          />
        ) : null}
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

interface ApiKeyFieldProps {
  value: string;
  error: string | undefined;
  hint: string;
  canKeepSavedKey: boolean;
  focusOnMount: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  onKeepSavedKey: () => void;
}

function ApiKeyField({ value, error, hint, canKeepSavedKey, focusOnMount, onChange, onBlur, onKeepSavedKey }: ApiKeyFieldProps) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-2">
      <TextInput
        id={FIELD_IDS.apiKey}
        type="password"
        autoComplete="off"
        autoFocus={focusOnMount}
        label={t("ai.connection.apiKey")}
        hint={hint}
        value={value}
        error={error}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      {canKeepSavedKey ? (
        <div>
          <Button size="small" variant="ghost" onClick={onKeepSavedKey}>
            {t("ai.connection.keepKey")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function SavedKey({ hint, onReplace }: { hint: string; onReplace: () => void }) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{t("ai.connection.apiKey")}</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink">{t("ai.connection.keyEnding", { hint })}</span>
        <Button size="small" onClick={onReplace}>
          {t("ai.connection.replaceKey")}
        </Button>
      </div>
    </div>
  );
}
