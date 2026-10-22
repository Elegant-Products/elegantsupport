import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";
import type { InstallSetupInput } from "../../../shared/types";
import { usesMockApi } from "../../api";
import { useInstallStatus, useSetUpInstall } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { TextInput } from "../../components/fields";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors, isValidEmail } from "../../lib/validation";
import { AuthCard } from "./auth-card";
import { PasswordRules } from "./password-rules";

/**
 * The first run of a self-hosted install: creates the workspace and its owner, then
 * opens the inbox. Once a workspace exists the page only says so. It sits outside the
 * app frame; the sign-in page sends people here while the install needs setting up.
 */
export function InstallPage() {
  const { t } = useTranslation("install");
  const status = useInstallStatus();

  if (status.isPending) {
    return (
      <AuthCard title={t("title")} description={t("checking")}>
        <SkeletonRows rows={3} />
      </AuthCard>
    );
  }
  if (status.isError) {
    return (
      <AuthCard title={t("title")} description={t("notChecked")}>
        <SectionError what={t("what")} onRetry={() => void status.refetch()} retrying={status.isFetching} />
      </AuthCard>
    );
  }
  if (!status.data.needsSetup) {
    return <AlreadySetUpCard />;
  }
  return <InstallForm />;
}

function AlreadySetUpCard() {
  const { t } = useTranslation("install");
  return (
    <AuthCard title={t("doneTitle")} description={t("doneDescription")}>
      <ButtonLink to="/sign-in" variant="primary" className="w-full">
        {t("account:signIn")}
      </ButtonLink>
      {usesMockApi ? <p className="text-center text-[13px] text-muted">{t("demoHint")}</p> : null}
    </AuthCard>
  );
}

type InstallField = "workspaceName" | "name" | "email" | "password";
type InstallValues = Record<InstallField, string>;
type InstallErrors = Partial<Record<InstallField, string>>;

/** In the order the fields appear on screen. */
const FIELD_IDS: Record<InstallField, string> = {
  workspaceName: "install-workspace-name",
  name: "install-name",
  email: "install-email",
  password: "install-password",
};

function findErrors(values: InstallValues, t: TFunction): InstallErrors {
  const errors: InstallErrors = {};
  if (values.workspaceName.trim() === "") {
    errors.workspaceName = t("install:workspaceNameError");
  }
  if (values.name.trim() === "") {
    errors.name = t("install:nameError");
  }
  if (!isValidEmail(values.email)) {
    errors.email = t("install:emailError");
  }
  if (!isStrongPassword(values.password)) {
    errors.password = t("account:passwordRules.error", { min: MIN_PASSWORD_LENGTH });
  }
  return errors;
}

/** The timezone this browser is in, as the workspace's starting timezone. It can be changed in Settings → Workspace. */
function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function InstallForm() {
  const { t } = useTranslation("install");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const setUp = useSetUpInstall();
  const [values, setValues] = useState<InstallValues>({ workspaceName: "", name: "", email: "", password: "" });
  const [triedToSubmit, setTriedToSubmit] = useState(false);

  // Problems appear after the first Submit and then follow what the person types.
  const errors = triedToSubmit ? findErrors(values, t) : {};

  function change(field: InstallField, value: string) {
    setValues({ ...values, [field]: value });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    const found = findErrors(values, t);
    if (hasErrors(found)) {
      focusFirstError(FIELD_IDS, found);
      return;
    }
    const input: InstallSetupInput = {
      workspaceName: values.workspaceName.trim(),
      name: values.name.trim(),
      email: values.email.trim(),
      password: values.password,
      timezone: browserTimezone(),
    };
    setUp.mutate(input, {
      onSuccess: () => {
        showToast(t("created", { workspace: input.workspaceName }));
        navigate("/inbox/unassigned");
      },
    });
  }

  return (
    <AuthCard title={t("title")} description={t("description")} width="wide">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={FIELD_IDS.workspaceName}
          label={t("workspaceName")}
          hint={t("workspaceNameHint")}
          value={values.workspaceName}
          error={errors.workspaceName}
          required
          autoComplete="organization"
          onChange={(event) => change("workspaceName", event.target.value)}
        />
        <TextInput
          id={FIELD_IDS.name}
          label={t("name")}
          value={values.name}
          error={errors.name}
          required
          autoComplete="name"
          onChange={(event) => change("name", event.target.value)}
        />
        <TextInput
          id={FIELD_IDS.email}
          type="email"
          label={t("email")}
          value={values.email}
          error={errors.email}
          required
          autoComplete="email"
          onChange={(event) => change("email", event.target.value)}
        />
        <div className="flex flex-col gap-2">
          <TextInput
            id={FIELD_IDS.password}
            type="password"
            label={t("password")}
            value={values.password}
            error={errors.password}
            required
            autoComplete="new-password"
            onChange={(event) => change("password", event.target.value)}
          />
          <PasswordRules password={values.password} />
        </div>
        {setUp.isError ? <InlineMessage tone="error">{errorMessage(setUp.error, t("failed"))}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={setUp.isPending} className="w-full">
          {t("submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
