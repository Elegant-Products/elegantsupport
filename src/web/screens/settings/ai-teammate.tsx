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
import { getHostAiModel, type HostAiModelDisplay } from "../../extensions";
import { AI_DAILY_CALL_LIMIT_MAX, DEFAULT_AI_MODELS } from "../../../shared/ai";

type AiField = "provider" | "apiKey" | "model" | "dailyCallLimit" | "handoffMessage";
/** Where the AI teammate's model comes from: the host's own (only offered when the host has one), or the workspace's key. */
type ModelSource = "host" | "ownKey";
type AiErrors = Partial<Record<AiField, string>>;

/** In the order the fields appear on screen, so the first error gets the focus. */
const FIELD_IDS: Record<AiField, string> = {
  provider: "ai-provider",
  apiKey: "ai-api-key",
  model: "ai-model",
  dailyCallLimit: "ai-daily-call-limit",
  handoffMessage: "ai-handoff-message",
};
const FIELDS = Object.keys(FIELD_IDS) as AiField[];
const PROVIDERS: AiProvider[] = ["openai", "anthropic"];
const MODES: AiSettings["mode"][] = ["draft_only", "resolve_simple"];
const HANDOFF_MAX_LENGTH = 300;

/** A saved key always wins, so the host's model is the choice only while there is none. */
function savedModelSource(hostModel: HostAiModelDisplay | null, settings: AiSettings): ModelSource {
  if (hostModel !== null && settings.keyHint === null) {
    return "host";
  }
  return "ownKey";
}

/** The limit as a whole number from 1 to the maximum, or null when the field holds anything else. */
function parseDailyCallLimit(text: string): number | null {
  const limit = Number(text);
  if (text.trim() === "" || !Number.isInteger(limit) || limit < 1 || limit > AI_DAILY_CALL_LIMIT_MAX) {
    return null;
  }
  return limit;
}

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
  // Kept as typed, so a half-written number can be corrected without jumping.
  const [dailyCallLimitText, setDailyCallLimitText] = useState(String(settings.dailyCallLimit));
  const [apiKey, setApiKey] = useState("");
  const [replacingKey, setReplacingKey] = useState(false);
  const [errors, setErrors] = useState<AiErrors>({});
  // The host's model is a choice only when the server says it runs one.
  const hostModel = settings.hostProvidesModel ? getHostAiModel() : null;
  const initialModelSource = savedModelSource(hostModel, settings);
  const [modelSource, setModelSource] = useState<ModelSource>(initialModelSource);

  const usesOwnKey = modelSource === "ownKey";
  // A saved key only works for the provider it was saved with.
  const hasSavedKey = settings.keyHint !== null && provider === settings.provider;
  const showKeyField = !hasSavedKey || replacingKey;
  const showHandoff = mode === "resolve_simple";

  /** What Save sends, apart from a new key. On the host's model, the key's provider and model stay as saved. */
  function valuesToSave(): AiSettingsInput {
    const dailyCallLimit = parseDailyCallLimit(dailyCallLimitText) ?? settings.dailyCallLimit;
    const common = { enabled, mode, useKnowledgeBase, handoffMessage: handoffMessage.trim(), dailyCallLimit };
    if (!usesOwnKey) {
      const removeApiKey = settings.keyHint !== null;
      return { ...common, provider: settings.provider, model: settings.model, removeApiKey };
    }
    return { ...common, provider, model: model.trim(), removeApiKey: false };
  }

  const savedValues: AiSettingsInput = {
    enabled: settings.enabled,
    provider: settings.provider,
    model: settings.model,
    mode: settings.mode,
    useKnowledgeBase: settings.useKnowledgeBase,
    handoffMessage: settings.handoffMessage,
    dailyCallLimit: settings.dailyCallLimit,
    removeApiKey: false,
  };
  const isDirty =
    valuesDiffer(valuesToSave(), savedValues) ||
    modelSource !== initialModelSource ||
    apiKey.trim() !== "" ||
    dailyCallLimitText !== String(settings.dailyCallLimit);
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findError(field: AiField): string | undefined {
    if (field === "apiKey" && usesOwnKey && enabled && !hasSavedKey && apiKey.trim() === "") {
      return t("ai.connection.apiKeyRequired");
    }
    if (field === "model" && usesOwnKey && model.trim() === "") {
      return t("ai.connection.modelRequired");
    }
    if (field === "dailyCallLimit" && parseDailyCallLimit(dailyCallLimitText) === null) {
      return t("ai.behaviour.dailyCallLimitInvalid", { max: AI_DAILY_CALL_LIMIT_MAX.toLocaleString() });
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

  /** A model name only works with its own provider, so picking a provider fills in that provider's default model. */
  function changeProvider(value: string) {
    const nextProvider = value as AiProvider;
    setProvider(nextProvider);
    setModel(DEFAULT_AI_MODELS[nextProvider]);
    setErrors({ ...errors, apiKey: undefined, model: undefined });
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
    if (usesOwnKey && showKeyField && apiKey.trim() !== "") {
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

  /** The workspace's own provider, key and model. */
  function ownKeyFields() {
    return (
      <>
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
      </>
    );
  }

  const providerOptions = PROVIDERS.map((value) => ({ value, label: t(`ai.connection.providers.${value}`) }));
  const modeOptions = MODES.map((value) => ({ value, label: t(`ai.behaviour.modes.${value}`) }));
  const saveError = errorMessage(saveSettings.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Panel>
        <Switch label={t("ai.enable")} description={t("ai.enableDescription")} checked={enabled} onChange={setEnabled} />
        {usesOwnKey ? <p className="text-[13px] text-muted">{t("ai.billingNote")}</p> : null}
      </Panel>

      <Panel title={t("ai.connection.title")}>
        {hostModel ? (
          <ModelSourceChoice
            hostModel={hostModel}
            value={modelSource}
            onChange={(value) => {
              setModelSource(value);
              clearError("apiKey");
            }}
          />
        ) : null}
        {usesOwnKey ? ownKeyFields() : null}
      </Panel>

      <Panel title={t("ai.behaviour.title")}>
        <ChoiceGroup label={t("ai.behaviour.mode")} value={mode} options={modeOptions} onChange={setMode} />
        {showHandoff ? <p className="text-[13px] text-muted">{t("widget.form.automaticEmails")}</p> : null}
        <Checkbox checked={useKnowledgeBase} onChange={setUseKnowledgeBase} label={t("ai.behaviour.useKnowledgeBase")} />
        <TextInput
          id={FIELD_IDS.dailyCallLimit}
          type="number"
          inputMode="numeric"
          min={1}
          max={AI_DAILY_CALL_LIMIT_MAX}
          label={t("ai.behaviour.dailyCallLimit")}
          hint={usesOwnKey ? t("ai.behaviour.dailyCallLimitHint") : t("ai.behaviour.dailyCallLimitHostHint")}
          required
          value={dailyCallLimitText}
          error={errors.dailyCallLimit}
          onChange={(event) => {
            setDailyCallLimitText(event.target.value);
            clearError("dailyCallLimit");
          }}
          onBlur={() => checkField("dailyCallLimit")}
          fieldClassName="max-w-xs"
        />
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

interface ModelSourceChoiceProps {
  hostModel: HostAiModelDisplay;
  value: ModelSource;
  onChange: (value: ModelSource) => void;
}

/** The host's own model or the workspace's key. Only shown when the host has a model of its own. */
function ModelSourceChoice({ hostModel, value, onChange }: ModelSourceChoiceProps) {
  const { t } = useTranslation("settings");
  const options = [
    { value: "host" as const, label: t(hostModel.labelKey, hostModel.values), description: t(hostModel.descriptionKey, hostModel.values) },
    { value: "ownKey" as const, label: t("ai.connection.ownKey"), description: t("ai.connection.ownKeyDescription") },
  ];
  return <ChoiceGroup id="ai-model-source" label={t("ai.connection.source")} value={value} options={options} onChange={onChange} />;
}
