import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { WidgetFieldRule, WidgetLayout, WidgetSettings, WidgetSettingsInput } from "../../../shared/types";
import { WIDGET_LAUNCHER_LABEL_MAX_LENGTH, WIDGET_WELCOME_MAX_LENGTH } from "../../../shared/widget";
import {
  useAiSettings,
  useCurrentAgent,
  useKbArticles,
  useSatisfactionSettings,
  useSaveWidgetSettings,
  useWidgetSettings,
  useWorkspace,
} from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { Callout } from "../../components/callout";
import { ChoiceGroup } from "../../components/choice-group";
import { Textarea, TextInput } from "../../components/fields";
import { CopyField, LoadingCard, Panel } from "../../components/layout";
import { useLeaveGuard, valuesDiffer } from "../../components/leave-guard";
import { Select, type SelectOption } from "../../components/select";
import { SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { Segmented, Switch } from "../../components/toggles";
import { errorMessage } from "../../lib/validation";
import { WidgetPreview } from "../../widget/widget-preview";
import { useHelpCentreSettings } from "../../help-centre/queries";
import { FormFooter } from "./settings-parts";
import { SectionPage } from "../../components/section-layout";
import { useDomainStaging, WidgetDomains } from "./widget-domains";
import { LayoutPicture } from "./widget-layout-picture";
import { useAwayUntil } from "../../widget/use-away-until";

type EditableSettings = WidgetSettingsInput;

/**
 * Settings → Website widget: install it on your site, choose what customers
 * see (article suggestions, AI answers, live chat, the contact form), with a
 * working preview on the right.
 */
export function WidgetSettingsPage() {
  const { t } = useTranslation("settings");
  const widget = useWidgetSettings();

  return (
    <SectionPage title={t("nav.widget")} description={t("widget.description")}>
      {widget.isPending ? <LoadingCard rows={6} /> : null}
      {widget.isError ? <SectionError what={t("nav.widget")} onRetry={() => void widget.refetch()} retrying={widget.isFetching} /> : null}
      {widget.data ? <WidgetForm saved={widget.data} /> : null}
    </SectionPage>
  );
}

/**
 * The preview on its own, at /embed/widget in the demo only (app.tsx): the same preview as on this
 * page, on the saved settings, for a frame on the marketing site (embed.ts).
 */
export function WidgetPreviewPage() {
  const { t } = useTranslation("settings");
  const widget = useWidgetSettings();

  return (
    <div className="mx-auto max-w-md p-4">
      {widget.isPending ? <LoadingCard rows={6} /> : null}
      {widget.isError ? <SectionError what={t("nav.widget")} onRetry={() => void widget.refetch()} retrying={widget.isFetching} /> : null}
      {widget.data ? <LivePreview settings={editableFrom(widget.data)} /> : null}
    </div>
  );
}

function editableFrom(settings: WidgetSettings): EditableSettings {
  return {
    enabled: settings.enabled,
    allowedDomains: settings.allowedDomains,
    layout: settings.layout,
    position: settings.position,
    launcherLabel: settings.launcherLabel,
    welcomeMessage: settings.welcomeMessage,
    articleSuggestions: settings.articleSuggestions,
    aiAnswers: settings.aiAnswers,
    nameField: settings.nameField,
    subjectField: settings.subjectField,
    attachments: settings.attachments,
    spamProtection: settings.spamProtection,
    liveChat: settings.liveChat,
    aiFirstResponder: settings.aiFirstResponder,
    chatEmail: settings.chatEmail,
  };
}

/** What a customer pastes into their site: the install's widget.js with this workspace's embed key. */
function installSnippet(settings: WidgetSettings): string {
  return `<script src="${settings.scriptUrl}" data-workspace="${settings.embedKey}" async></script>`;
}

function WidgetForm({ saved }: { saved: WidgetSettings }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const saveWidget = useSaveWidgetSettings();
  const [settings, setSettings] = useState<EditableSettings>(() => editableFrom(saved));

  function change<Key extends keyof EditableSettings>(key: Key, value: EditableSettings[Key]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  const domainStaging = useDomainStaging(settings.allowedDomains, (domains) => change("allowedDomains", domains));
  const isDirty = valuesDiffer(settings, editableFrom(saved)) || domainStaging.hasDraft;
  const { leaveDialog } = useLeaveGuard(isDirty);

  function submit(event: FormEvent) {
    event.preventDefault();
    // A site typed but not added yet is added now, or the field says why it can't be.
    const domains = domainStaging.addDraftBeforeSave();
    if (domains === null) {
      return;
    }
    saveWidget.mutate({ ...settings, allowedDomains: domains }, { onSuccess: () => showToast(t("widget.saved")) });
  }

  const saveError = errorMessage(saveWidget.error, t("common:states.saveFailed"));
  const snippet = installSnippet(saved);

  return (
    <div className="grid grid-cols-1 items-start gap-6 @3xl:grid-cols-[minmax(0,1fr)_398px]">
      <form noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-6">
        <Panel title={t("widget.install.title")} description={t("widget.install.description")}>
          <Switch
            checked={settings.enabled}
            onChange={(value) => change("enabled", value)}
            label={t("widget.install.enabled")}
            description={t("widget.install.enabledHint")}
          />
          <CopyField label={t("widget.install.snippet")} value={snippet} />
          <WidgetDomains domains={settings.allowedDomains} onChange={(domains) => change("allowedDomains", domains)} staging={domainStaging} />
        </Panel>

        <Panel title={t("widget.look.title")} description={t("widget.look.description")}>
          <ChoiceGroup<WidgetLayout>
            label={t("widget.look.layout")}
            value={settings.layout}
            onChange={(layout) => change("layout", layout)}
            options={[
              { value: "tabs", label: t("widget.look.tabs"), description: t("widget.look.tabsHint"), icon: <LayoutPicture layout="tabs" /> },
              { value: "simple", label: t("widget.look.simple"), description: t("widget.look.simpleHint"), icon: <LayoutPicture layout="simple" /> },
            ]}
          />
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium text-ink">{t("widget.look.position")}</span>
            <Segmented<"left" | "right">
              label={t("widget.look.position")}
              value={settings.position}
              onChange={(position) => change("position", position)}
              options={[
                { value: "left", label: t("widget.look.left") },
                { value: "right", label: t("widget.look.right") },
              ]}
            />
          </div>
          <TextInput
            label={t("widget.look.launcher")}
            maxLength={WIDGET_LAUNCHER_LABEL_MAX_LENGTH}
            value={settings.launcherLabel}
            onChange={(event) => change("launcherLabel", event.target.value)}
          />
          <Textarea
            label={t("widget.look.welcome")}
            maxLength={WIDGET_WELCOME_MAX_LENGTH}
            rows={2}
            value={settings.welcomeMessage}
            onChange={(event) => change("welcomeMessage", event.target.value)}
          />
          <p className="text-[13px] text-muted">
            {t("widget.look.colourNote")}{" "}
            <ButtonLink to="/settings/branding" size="small" variant="ghost">
              {t("nav.branding")}
            </ButtonLink>
          </p>
        </Panel>

        <AnswersPanel settings={settings} onChange={change} />
        <ChatPanel settings={settings} onChange={change} />
        <ContactFormPanel settings={settings} onChange={change} />

        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={saveWidget.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
        {leaveDialog}
      </form>

      <LivePreview settings={settings} />
    </div>
  );
}

type ChangeSetting = <Key extends keyof EditableSettings>(key: Key, value: EditableSettings[Key]) => void;

function AnswersPanel({ settings, onChange }: { settings: EditableSettings; onChange: ChangeSetting }) {
  const { t } = useTranslation("settings");
  const ai = useAiSettings();
  const aiTeammateOff = ai.data !== undefined && !ai.data.enabled;

  return (
    <Panel title={t("widget.answers.title")} description={t("widget.answers.description")}>
      <Switch
        checked={settings.articleSuggestions}
        onChange={(value) => onChange("articleSuggestions", value)}
        label={t("widget.answers.suggestions")}
        description={t("widget.answers.suggestionsHint")}
      />
      <Switch
        checked={settings.aiAnswers && !aiTeammateOff}
        disabled={aiTeammateOff}
        onChange={(value) => onChange("aiAnswers", value)}
        label={t("widget.answers.ai")}
        description={t("widget.answers.aiHint")}
      />
      {aiTeammateOff ? (
        <Callout tone="info">
          {t("widget.answers.aiOff")}{" "}
          <ButtonLink to="/settings/ai" size="small" variant="ghost">
            {t("nav.aiTeammate")}
          </ButtonLink>
        </Callout>
      ) : null}
    </Panel>
  );
}

function ChatPanel({ settings, onChange }: { settings: EditableSettings; onChange: ChangeSetting }) {
  const { t } = useTranslation("settings");
  const emailOptions: SelectOption<"required" | "optional">[] = [
    { value: "required", label: t("widget.fieldRules.required") },
    { value: "optional", label: t("widget.fieldRules.optional") },
  ];

  return (
    <Panel title={t("widget.chat.title")} description={t("widget.chat.description")}>
      <Switch
        checked={settings.liveChat}
        onChange={(value) => onChange("liveChat", value)}
        label={t("widget.chat.enabled")}
        description={t("widget.chat.enabledHint")}
      />
      {settings.liveChat ? (
        <>
          <Switch
            checked={settings.aiFirstResponder}
            onChange={(value) => onChange("aiFirstResponder", value)}
            label={t("widget.chat.aiFirst")}
            description={t("widget.chat.aiFirstHint")}
          />
          <Select
            label={t("widget.chat.email")}
            hint={t("widget.chat.emailHint")}
            options={emailOptions}
            value={settings.chatEmail}
            onChange={(value) => onChange("chatEmail", value)}
            fieldClassName="max-w-xs"
          />
        </>
      ) : null}
    </Panel>
  );
}

function ContactFormPanel({ settings, onChange }: { settings: EditableSettings; onChange: ChangeSetting }) {
  const { t } = useTranslation("settings");
  const ruleOptions: SelectOption<WidgetFieldRule>[] = [
    { value: "required", label: t("widget.fieldRules.required") },
    { value: "optional", label: t("widget.fieldRules.optional") },
    { value: "hidden", label: t("widget.fieldRules.hidden") },
  ];

  return (
    <Panel title={t("widget.form.title")} description={t("widget.form.description")}>
      <div className="grid gap-4 @lg:grid-cols-2">
        <Select label={t("widget.form.name")} options={ruleOptions} value={settings.nameField} onChange={(value) => onChange("nameField", value)} />
        <Select label={t("widget.form.subject")} options={ruleOptions} value={settings.subjectField} onChange={(value) => onChange("subjectField", value)} />
      </div>
      <p className="text-[13px] text-muted">{t("widget.form.alwaysAsked")}</p>
      <Switch
        checked={settings.attachments}
        onChange={(value) => onChange("attachments", value)}
        label={t("widget.form.attachments")}
        description={t("widget.form.attachmentsHint")}
      />
      <Switch
        checked={settings.spamProtection}
        onChange={(value) => onChange("spamProtection", value)}
        label={t("widget.form.spam")}
        description={t("widget.form.spamHint")}
      />
    </Panel>
  );
}

/** The widget as customers will see it, updating as settings change. Sticky beside the form on wide screens. */
function LivePreview({ settings }: { settings: EditableSettings }) {
  const { t } = useTranslation("settings");
  const workspace = useWorkspace();
  // The preview's teammate is the person looking at it.
  const me = useCurrentAgent();
  const helpCentre = useHelpCentreSettings();
  const articles = useKbArticles(null);
  const satisfaction = useSatisfactionSettings();
  const [teamOnline, setTeamOnline] = useState(true);
  const awayUntil = useAwayUntil();

  return (
    <aside className="flex flex-col gap-3 @3xl:sticky @3xl:top-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{t("widget.preview.title")}</h2>
        {settings.liveChat ? (
          <Segmented<"online" | "away">
            label={t("widget.preview.teamStatus")}
            value={teamOnline ? "online" : "away"}
            onChange={(status) => setTeamOnline(status === "online")}
            options={[
              { value: "online", label: t("widget.preview.online") },
              { value: "away", label: t("widget.preview.away") },
            ]}
          />
        ) : null}
      </div>
      <div className="flex justify-center rounded-panel border border-line bg-widget-page p-2">
        {workspace.data && satisfaction.data ? (
          <WidgetPreview
            key={`${settings.layout}-${settings.liveChat}-${settings.aiFirstResponder}-${settings.chatEmail}-${teamOnline}`}
            settings={settings}
            satisfaction={satisfaction.data}
            brandColor={workspace.data.brandColor}
            workspaceName={workspace.data.name}
            logoUrl={workspace.data.logoUrl}
            helpCentreName={helpCentre.data?.title ?? ""}
            articles={articles.data}
            teamOnline={teamOnline}
            teammateName={me.data?.name ?? ""}
            awayUntil={awayUntil}
          />
        ) : null}
      </div>
      <p className="text-[13px] text-muted">{t("widget.preview.hint")}</p>
    </aside>
  );
}
