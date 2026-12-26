import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { normalizeStoreUrl, storeNameOf } from "../../../shared/stores";
import type { FluentCartSettings, FluentCartSettingsInput, StoreConnectionTest } from "../../../shared/types";
import { useDisconnectFluentCart, useFluentCartSettings, useSaveFluentCartSettings, useTestFluentCartConnection } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { TextInput } from "../../components/fields";
import { LoadingCard, Panel } from "../../components/layout";
import { useLeaveGuard } from "../../components/leave-guard";
import { ConfirmDialog } from "../../components/modal";
import { InlineMessage, SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { SectionPage } from "../../components/section-layout";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { ApprovalPanel } from "./fluentcart-approval-panel";
import { LicenceActionsPanel } from "./fluentcart-licence-panel";
import { FormFooter } from "./settings-parts";

type FluentCartField = "storeUrl" | "username" | "applicationPassword";
type FluentCartErrors = Partial<Record<FluentCartField, string>>;

/** In the order the fields appear on screen, so the first error gets the focus. */
const FIELD_IDS: Record<FluentCartField, string> = {
  storeUrl: "fluentcart-store-url",
  username: "fluentcart-username",
  applicationPassword: "fluentcart-application-password",
};
const FIELDS = Object.keys(FIELD_IDS) as FluentCartField[];
const APPLICATION_PASSWORDS_DOCS = "https://developer.wordpress.org/advanced-administration/security/application-passwords/";

/** Settings → FluentCart: connect the store whose orders, subscriptions and licences show beside each customer's tickets. */
export function FluentCartSettingsPage() {
  const { t } = useTranslation("stores");
  const settings = useFluentCartSettings();
  // Here rather than in the form, so a test started by saving still shows once the form starts again after connecting.
  const testConnection = useTestFluentCartConnection();
  const [enteringPassword, setEnteringPassword] = useState(false);
  useTestAfterApproval(testConnection);

  return (
    <SectionPage title={t("fluentCart.nav")} description={t("fluentCart.description")}>
      {settings.isPending ? <LoadingCard rows={4} /> : null}
      {settings.isError ? <SectionError what={t("fluentCart.what")} onRetry={() => void settings.refetch()} retrying={settings.isFetching} /> : null}
      {settings.data && !enteringPassword ? (
        <div className="flex flex-col gap-6">
          <ApprovalPanel key={String(settings.data.connected)} settings={settings.data} onEnterPassword={() => setEnteringPassword(true)} />
          {settings.data.connected ? <LicenceActionsPanel settings={settings.data} /> : null}
          {settings.data.connected ? <ConnectionChecks settings={settings.data} testConnection={testConnection} /> : null}
        </div>
      ) : null}
      {/* Connecting or disconnecting starts the form again from what is saved. */}
      {settings.data && enteringPassword ? (
        <FluentCartForm
          key={String(settings.data.connected)}
          settings={settings.data}
          testConnection={testConnection}
          onUseApproval={() => setEnteringPassword(false)}
        />
      ) : null}
    </SectionPage>
  );
}

type TestConnection = ReturnType<typeof useTestFluentCartConnection>;

/** Arriving from an approval in WordPress (/connect-fluentcart): check straight away that the store answers. */
function useTestAfterApproval(testConnection: TestConnection) {
  const location = useLocation();
  const navigate = useNavigate();
  const started = useRef(false);
  const justConnected = (location.state as { justConnected?: boolean } | null)?.justConnected === true;

  useEffect(() => {
    if (!justConnected || started.current) {
      return;
    }
    started.current = true;
    testConnection.mutate();
    // Once: reloading the page shouldn't test again.
    navigate(location.pathname, { replace: true, state: null });
  }, [justConnected, location.pathname, navigate, testConnection]);
}

interface FluentCartFormProps {
  settings: FluentCartSettings;
  testConnection: TestConnection;
  onUseApproval: () => void;
}

/** The other way to connect: a username and an application password made by hand in WordPress. */
function FluentCartForm({ settings, testConnection, onUseApproval }: FluentCartFormProps) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const saveSettings = useSaveFluentCartSettings();
  const [storeUrl, setStoreUrl] = useState(settings.storeUrl);
  const [username, setUsername] = useState(settings.username);
  const [applicationPassword, setApplicationPassword] = useState("");
  const [replacingPassword, setReplacingPassword] = useState(false);
  const [errors, setErrors] = useState<FluentCartErrors>({});

  // A saved password belongs to one user on one site.
  const sameStoreAndUser = normalizeStoreUrl(storeUrl) === settings.storeUrl && username.trim() === settings.username;
  const hasSavedPassword = settings.connected && sameStoreAndUser;
  const showPasswordField = !hasSavedPassword || replacingPassword;
  const isDirty = storeUrl.trim() !== settings.storeUrl || username.trim() !== settings.username || applicationPassword.trim() !== "";
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findError(field: FluentCartField): string | undefined {
    if (field === "storeUrl" && normalizeStoreUrl(storeUrl) === null) {
      return t("fluentCart.connection.storeUrlInvalid");
    }
    if (field === "username" && username.trim() === "") {
      return t("fluentCart.connection.usernameRequired");
    }
    if (field === "applicationPassword" && showPasswordField && applicationPassword.trim() === "") {
      return t("fluentCart.connection.passwordRequired");
    }
    return undefined;
  }

  function clearError(field: FluentCartField) {
    setErrors({ ...errors, [field]: undefined });
  }

  function checkField(field: FluentCartField) {
    setErrors({ ...errors, [field]: findError(field) });
  }

  function valuesToSave(): FluentCartSettingsInput {
    const input: FluentCartSettingsInput = { storeUrl: storeUrl.trim(), username: username.trim() };
    if (showPasswordField) {
      input.applicationPassword = applicationPassword.trim();
    }
    return input;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: FluentCartErrors = {};
    for (const field of FIELDS) {
      nextErrors[field] = findError(field);
    }
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      focusFirstError(FIELD_IDS, nextErrors);
      return;
    }
    testConnection.reset();
    saveSettings.mutate(valuesToSave(), {
      onSuccess: (saved) => {
        setStoreUrl(saved.storeUrl);
        setUsername(saved.username);
        setApplicationPassword("");
        setReplacingPassword(false);
        showToast(t("fluentCart.saved"));
        // Saving says nothing about whether the store answers, so check straight away.
        testConnection.mutate();
      },
    });
  }

  const saveError = errorMessage(saveSettings.error, t("common:states.saveFailed"));
  let submitLabel = t("fluentCart.connect");
  let connectionStatus = t("fluentCart.notConnected");
  let passwordHint = t("fluentCart.connection.passwordHint");
  if (settings.connected) {
    submitLabel = t("common:actions.save");
    connectionStatus = t("fluentCart.connected", { store: storeNameOf(settings.storeUrl) });
    passwordHint = t("fluentCart.connection.passwordNeededAgain");
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Panel title={t("fluentCart.connection.title")} description={connectionStatus}>
        <TextInput
          id={FIELD_IDS.storeUrl}
          type="url"
          inputMode="url"
          autoComplete="url"
          label={t("fluentCart.connection.storeUrl")}
          hint={t("fluentCart.connection.storeUrlHint")}
          placeholder="https://"
          required
          value={storeUrl}
          error={errors.storeUrl}
          onChange={(event) => {
            setStoreUrl(event.target.value);
            clearError("storeUrl");
          }}
          onBlur={() => checkField("storeUrl")}
        />
        <TextInput
          id={FIELD_IDS.username}
          autoComplete="off"
          label={t("fluentCart.connection.username")}
          hint={t("fluentCart.connection.usernameHint")}
          required
          value={username}
          error={errors.username}
          onChange={(event) => {
            setUsername(event.target.value);
            clearError("username");
          }}
          onBlur={() => checkField("username")}
        />
        {showPasswordField ? (
          <PasswordField
            value={applicationPassword}
            error={errors.applicationPassword}
            hint={passwordHint}
            canKeepSavedPassword={hasSavedPassword}
            focusOnMount={replacingPassword}
            onChange={(value) => {
              setApplicationPassword(value);
              clearError("applicationPassword");
            }}
            onBlur={() => checkField("applicationPassword")}
            onKeepSavedPassword={() => {
              setReplacingPassword(false);
              setApplicationPassword("");
              clearError("applicationPassword");
            }}
          />
        ) : (
          <SavedPassword onReplace={() => setReplacingPassword(true)} />
        )}
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={APPLICATION_PASSWORDS_DOCS} variant="ghost" size="small">
            {t("fluentCart.connection.docsLink")}
          </ButtonLink>
          <Button variant="ghost" size="small" onClick={onUseApproval}>
            {t("fluentCart.approval.useApproval")}
          </Button>
        </div>
      </Panel>

      {settings.connected && !isDirty ? <ConnectionChecks settings={settings} testConnection={testConnection} /> : null}

      <FormFooter error={saveError} unsaved={isDirty}>
        <Button type="submit" variant="primary" loading={saveSettings.isPending}>
          {submitLabel}
        </Button>
      </FormFooter>
      {leaveDialog}
    </form>
  );
}

interface PasswordFieldProps {
  value: string;
  error: string | undefined;
  hint: string;
  canKeepSavedPassword: boolean;
  focusOnMount: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  onKeepSavedPassword: () => void;
}

function PasswordField({ value, error, hint, canKeepSavedPassword, focusOnMount, onChange, onBlur, onKeepSavedPassword }: PasswordFieldProps) {
  const { t } = useTranslation("stores");
  return (
    <div className="flex flex-col gap-2">
      <TextInput
        id={FIELD_IDS.applicationPassword}
        type="password"
        autoComplete="off"
        autoFocus={focusOnMount}
        label={t("fluentCart.connection.password")}
        hint={hint}
        required
        value={value}
        error={error}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      {canKeepSavedPassword ? (
        <div>
          <Button size="small" variant="ghost" onClick={onKeepSavedPassword}>
            {t("fluentCart.connection.keepPassword")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** A saved password is never shown, not even in part: only that there is one. */
function SavedPassword({ onReplace }: { onReplace: () => void }) {
  const { t } = useTranslation("stores");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{t("fluentCart.connection.password")}</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink">{t("fluentCart.connection.passwordSaved")}</span>
        <Button size="small" onClick={onReplace}>
          {t("fluentCart.connection.replacePassword")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Test connection and Disconnect, for a saved connection with nothing unsaved. Saving
 * runs the same test, so its answer shows here too.
 */
function ConnectionChecks({ settings, testConnection }: { settings: FluentCartSettings; testConnection: TestConnection }) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const disconnect = useDisconnectFluentCart();
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const store = storeNameOf(settings.storeUrl);

  function disconnectNow() {
    disconnect.mutate(undefined, {
      onSuccess: () => {
        setConfirmingDisconnect(false);
        testConnection.reset();
        showToast(t("fluentCart.disconnect.done"));
      },
    });
  }

  return (
    <Panel title={t("fluentCart.test.title")} description={t("fluentCart.test.description", { store })}>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => testConnection.mutate()} loading={testConnection.isPending}>
          {t("fluentCart.test.action")}
        </Button>
        <Button variant="danger" onClick={() => setConfirmingDisconnect(true)}>
          {t("fluentCart.disconnect.action")}
        </Button>
      </div>
      <TestResult test={testConnection.data ?? null} error={errorMessage(testConnection.error, t("fluentCart.test.failed"))} />
      <ConfirmDialog
        open={confirmingDisconnect}
        onClose={() => setConfirmingDisconnect(false)}
        onConfirm={disconnectNow}
        title={t("fluentCart.disconnect.title")}
        body={t("fluentCart.disconnect.body", { store })}
        confirmLabel={t("fluentCart.disconnect.confirm")}
        danger
        loading={disconnect.isPending}
        error={errorMessage(disconnect.error, t("common:states.saveFailed"))}
      />
    </Panel>
  );
}

/** What Test connection found, in words; nothing before it has run. */
function TestResult({ test, error }: { test: StoreConnectionTest | null; error: string | null }) {
  const { t } = useTranslation("stores");
  if (error) {
    return <InlineMessage tone="error">{error}</InlineMessage>;
  }
  if (!test) {
    return null;
  }
  if (test.problem) {
    return <InlineMessage tone="error">{t(`problems.${test.problem}`)}</InlineMessage>;
  }
  if (test.licencesUnavailable === "notSupported") {
    return <InlineMessage tone="info">{t("fluentCart.test.workingWithoutPro")}</InlineMessage>;
  }
  if (test.licencesUnavailable === "missingPermission") {
    return <InlineMessage tone="info">{t("fluentCart.test.workingWithoutLicencePermission")}</InlineMessage>;
  }
  return <InlineMessage tone="success">{t("fluentCart.test.working")}</InlineMessage>;
}
