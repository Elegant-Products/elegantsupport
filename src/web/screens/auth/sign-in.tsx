import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { usesMockApi } from "../../api";
import { exampleIdentity } from "../../api/demo-identity";
import { useInstallStatus, useSignIn } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { InlineMessage } from "../../components/states";
import { phoneTapHeight } from "../../components/tap-area";
import { CONNECT_STORE_PATH, hasSignUpPage, NEW_WORKSPACE_PATH, SIGN_UP_PATH } from "../../extensions";
import { cx } from "../../lib/cx";
import { errorMessage, focusFirstError, hasErrors, isValidEmail } from "../../lib/validation";
import { AuthCard } from "./auth-card";
import { handedOverEmail, handOverEmail } from "./email-handoff";

/** In the order the fields appear on screen. */
const FIELD_IDS = { email: "sign-in-email", password: "sign-in-password" };

interface SignInErrors {
  email?: string;
  password?: string;
}

function findErrors(email: string, password: string, t: TFunction): SignInErrors {
  const errors: SignInErrors = {};
  if (!isValidEmail(email)) {
    errors.email = t("auth:signIn.errors.email");
  }
  if (password === "") {
    errors.password = t("auth:signIn.errors.password");
  }
  return errors;
}

const AFTER_SIGN_IN = "/inbox/unassigned";

/**
 * Where to go after signing in: the page that sent the person here (?next=, set when
 * a signed-out page asked them to sign in), or the inbox. Only a path on this site,
 * so a link can't send someone elsewhere after they sign in.
 */
function pageAfterSignIn(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  const isPathOnThisSite = next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\");
  if (isPathOnThisSite) {
    return next;
  }
  return AFTER_SIGN_IN;
}

/** Signed in with no workspace left (the cloud): create one first, unless they came to connect a store, which says who can let them back in. */
function pageWithoutWorkspace(search: string): string {
  const next = pageAfterSignIn(search);
  if (next.startsWith(`${CONNECT_STORE_PATH}?`)) {
    return next;
  }
  return NEW_WORKSPACE_PATH;
}

/** Sign in with email and password. This page sits outside the app frame. */
export function SignInPage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const location = useLocation();
  // Prefilled when the person comes back from resetting their password or an invite.
  const [email, setEmail] = useState(() => handedOverEmail(location.state));
  const [password, setPassword] = useState("");
  const [triedToSubmit, setTriedToSubmit] = useState(false);
  const signIn = useSignIn();
  const install = useInstallStatus();

  // Problems appear after the first Submit and then follow what the person types.
  const errors = triedToSubmit ? findErrors(email, password, t) : {};

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    const found = findErrors(email, password, t);
    if (hasErrors(found)) {
      focusFirstError(FIELD_IDS, found);
      return;
    }
    signIn.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (result) => {
          if (result.agent === null) {
            navigate(pageWithoutWorkspace(location.search));
            return;
          }
          navigate(pageAfterSignIn(location.search));
        },
      },
    );
  }

  // A self-hosted install with no workspace yet has nobody to sign in: set it up first.
  if (install.data?.needsSetup) {
    return <Navigate to="/install" replace />;
  }

  return (
    <AuthCard title={t("signIn.title")} description={t("signIn.description")}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={FIELD_IDS.email}
          type="email"
          label={t("signIn.email")}
          value={email}
          error={errors.email}
          required
          autoComplete="email"
          onChange={(event) => setEmail(event.target.value)}
        />
        <div className="flex flex-col gap-1.5">
          <TextInput
            id={FIELD_IDS.password}
            type="password"
            label={t("signIn.password")}
            value={password}
            error={errors.password}
            required
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
          />
          <Link
            to="/forgot-password"
            state={handOverEmail(email)}
            className={cx("relative self-start text-[13px] font-medium text-brand-ink hover:underline", phoneTapHeight)}
          >
            {t("signIn.forgotPassword")}
          </Link>
        </div>
        {signIn.isError ? <InlineMessage tone="error">{errorMessage(signIn.error, t("signIn.failed"))}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={signIn.isPending} className="w-full">
          {t("signIn.submit")}
        </Button>
      </form>

      {usesMockApi ? <p className="text-center text-[13px] text-muted">{t("signIn.demoHint", { email: exampleIdentity.agentEmail })}</p> : null}

      {hasSignUpPage() ? (
        <p className="text-center text-[13px] text-muted">
          {t("signIn.newHere")}{" "}
          <Link to={SIGN_UP_PATH} className="font-medium text-brand-ink hover:underline">
            {t("signIn.createWorkspace")}
          </Link>
        </p>
      ) : null}
    </AuthCard>
  );
}
