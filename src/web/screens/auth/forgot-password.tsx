import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { usesMockApi } from "../../api";
import { useRequestPasswordReset } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusField, isValidEmail } from "../../lib/validation";
import { BackToSignIn } from "./account-link-states";
import { AuthCard } from "./auth-card";
import { handedOverEmail } from "./email-handoff";

const EMAIL_FIELD_ID = "forgot-password-email";

/** The demo reset link in the mock; a real one only ever arrives by email. */
const DEMO_RESET_PATH = "/reset-password/rst_demo";

/**
 * Asks for a password reset link. It always answers with the same message,
 * so the page never tells anyone whether an email has an account.
 */
export function ForgotPasswordPage() {
  const { t } = useTranslation("account");
  const location = useLocation();
  const [email, setEmail] = useState(() => handedOverEmail(location.state));
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const requestReset = useRequestPasswordReset();

  function findEmailError(value: string): string | undefined {
    if (!isValidEmail(value)) {
      return t("forgot.emailError");
    }
    return undefined;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findEmailError(email);
    setEmailError(error);
    if (error) {
      focusField(EMAIL_FIELD_ID);
      return;
    }
    const trimmed = email.trim();
    requestReset.mutate(trimmed, { onSuccess: () => setSentTo(trimmed) });
  }

  if (sentTo !== null) {
    return <LinkSentCard email={sentTo} />;
  }

  return (
    <AuthCard title={t("forgot.title")} description={t("forgot.description")}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={EMAIL_FIELD_ID}
          type="email"
          label={t("forgot.email")}
          value={email}
          error={emailError}
          required
          autoComplete="email"
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError(undefined);
          }}
          onBlur={() => {
            if (email.trim() !== "") {
              setEmailError(findEmailError(email));
            }
          }}
        />
        {requestReset.isError ? <InlineMessage tone="error">{errorMessage(requestReset.error, t("forgot.failed"))}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={requestReset.isPending} className="w-full">
          {t("forgot.submit")}
        </Button>
      </form>
      <BackToSignIn />
    </AuthCard>
  );
}

/** The same answer for every email: if it has an account, the link is on its way. */
function LinkSentCard({ email }: { email: string }) {
  const { t } = useTranslation("account");
  const { showToast } = useToast();
  const sendAgain = useRequestPasswordReset();

  function resend() {
    sendAgain.mutate(email, { onSuccess: () => showToast(t("forgot.sentAgain")) });
  }

  return (
    <AuthCard title={t("forgot.sentTitle")} description={t("forgot.sentDescription", { email })}>
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-[13px] text-muted">{t("forgot.notArrived")}</p>
        <Button onClick={resend} loading={sendAgain.isPending}>
          {t("forgot.sendAgain")}
        </Button>
        {sendAgain.isError ? <InlineMessage tone="error">{errorMessage(sendAgain.error, t("forgot.failed"))}</InlineMessage> : null}
      </div>
      {usesMockApi ? (
        <p className="text-center text-[13px] text-muted">
          {t("forgot.demoHint")}{" "}
          <Link to={DEMO_RESET_PATH} className="font-medium text-brand-ink hover:underline">
            {t("forgot.demoLink")}
          </Link>
        </p>
      ) : null}
      <BackToSignIn />
    </AuthCard>
  );
}
