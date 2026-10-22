import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";
import { usePasswordResetLink, useResetPassword } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { TextInput } from "../../components/fields";
import { InlineMessage } from "../../components/states";
import { errorMessage, focusFirstError, hasErrors, isNotFound } from "../../lib/validation";
import { BackToSignIn, LinkErrorCard, LinkLoadingCard } from "./account-link-states";
import { AuthCard } from "./auth-card";
import { handOverEmail } from "./email-handoff";
import { PasswordRules } from "./password-rules";

/** In the order the fields appear on screen. */
const FIELD_IDS = { password: "reset-password-new", confirm: "reset-password-confirm" };

interface ResetErrors {
  password?: string;
  confirm?: string;
}

function findErrors(password: string, confirm: string, t: TFunction): ResetErrors {
  const errors: ResetErrors = {};
  if (!isStrongPassword(password)) {
    errors.password = t("account:passwordRules.error", { min: MIN_PASSWORD_LENGTH });
  }
  if (confirm !== password) {
    errors.confirm = t("account:reset.confirmError");
  }
  return errors;
}

/** Opened from the reset email: checks the link, then sets a new password. This page sits outside the app frame. */
export function ResetPasswordPage() {
  const { t } = useTranslation("account");
  const { token = "" } = useParams();
  const link = usePasswordResetLink(token);

  if (link.isPending) {
    return <LinkLoadingCard title={t("reset.title")} />;
  }
  if (link.isError) {
    if (isNotFound(link.error)) {
      return <ExpiredLinkCard />;
    }
    return <LinkErrorCard title={t("reset.title")} what={t("reset.what")} onRetry={() => void link.refetch()} retrying={link.isFetching} />;
  }
  if (link.data.status === "expired") {
    return <ExpiredLinkCard />;
  }
  return <NewPasswordForm token={token} email={link.data.email} />;
}

function NewPasswordForm({ token, email }: { token: string; email: string }) {
  const { t } = useTranslation("account");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [triedToSubmit, setTriedToSubmit] = useState(false);
  const resetPassword = useResetPassword();

  // Problems appear after the first Submit and then follow what the person types.
  const errors = triedToSubmit ? findErrors(password, confirm, t) : {};

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    const found = findErrors(password, confirm, t);
    if (hasErrors(found)) {
      focusFirstError(FIELD_IDS, found);
      return;
    }
    resetPassword.mutate({ token, password });
  }

  if (resetPassword.isSuccess) {
    return <PasswordChangedCard email={email} />;
  }

  return (
    <AuthCard title={t("reset.title")} description={t("reset.description", { email })}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {/* Lets a password manager save the new password against the right account. */}
        <input type="email" value={email} autoComplete="username" readOnly hidden />
        <div className="flex flex-col gap-2">
          <TextInput
            id={FIELD_IDS.password}
            type="password"
            label={t("reset.password")}
            value={password}
            error={errors.password}
            required
            autoComplete="new-password"
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordRules password={password} />
        </div>
        <TextInput
          id={FIELD_IDS.confirm}
          type="password"
          label={t("reset.confirm")}
          value={confirm}
          error={errors.confirm}
          required
          autoComplete="new-password"
          onChange={(event) => setConfirm(event.target.value)}
        />
        {resetPassword.isError ? <InlineMessage tone="error">{errorMessage(resetPassword.error, t("reset.failed"))}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={resetPassword.isPending} className="w-full">
          {t("reset.submit")}
        </Button>
      </form>
      <BackToSignIn />
    </AuthCard>
  );
}

function ExpiredLinkCard() {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("reset.expiredTitle")} description={t("reset.expiredDescription")}>
      <ButtonLink to="/forgot-password" variant="primary" className="w-full">
        {t("reset.newLink")}
      </ButtonLink>
      <BackToSignIn />
    </AuthCard>
  );
}

function PasswordChangedCard({ email }: { email: string }) {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("reset.doneTitle")} description={t("reset.doneDescription")}>
      <ButtonLink to="/sign-in" state={handOverEmail(email)} variant="primary" className="w-full">
        {t("signIn")}
      </ButtonLink>
    </AuthCard>
  );
}
