import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Invite } from "../../../shared/types";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";
import type { AcceptInviteInput } from "../../api";
import { useAcceptInvite } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { InlineMessage } from "../../components/states";
import { phoneTapHeight } from "../../components/tap-area";
import { useToast } from "../../components/toast";
import { cx } from "../../lib/cx";
import { firstName } from "../../lib/format";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { AuthCard } from "./auth-card";
import { handOverEmail } from "./email-handoff";
import { PasswordRules } from "./password-rules";

/** In the order the fields appear on screen. Someone with an account has no name field. */
const FIELD_IDS = { name: "invite-name", password: "invite-password" };

interface InviteErrors {
  name?: string;
  password?: string;
}

/** A new account needs a name and a password that meets the rules; an existing one just its password. */
function findErrors(invite: Invite, name: string, password: string, t: TFunction): InviteErrors {
  const errors: InviteErrors = {};
  if (invite.hasAccount) {
    if (password === "") {
      errors.password = t("account:invite.accountPasswordError");
    }
    return errors;
  }
  if (name.trim() === "") {
    errors.name = t("account:invite.nameError");
  }
  if (!isStrongPassword(password)) {
    errors.password = t("account:passwordRules.error", { min: MIN_PASSWORD_LENGTH });
  }
  return errors;
}

function acceptInput(invite: Invite, name: string, password: string): AcceptInviteInput {
  if (invite.hasAccount) {
    return { kind: "existingAccount", password };
  }
  return { kind: "newAccount", name: name.trim(), password };
}

/** Joins the workspace from a pending invite, then opens the inbox. */
export function InviteForm({ token, invite }: { token: string; invite: Invite }) {
  const { t } = useTranslation("account");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const acceptInvite = useAcceptInvite();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [triedToSubmit, setTriedToSubmit] = useState(false);

  // Problems appear after the first Submit and then follow what the person types.
  const errors = triedToSubmit ? findErrors(invite, name, password, t) : {};
  const workspace = invite.workspaceName;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    const found = findErrors(invite, name, password, t);
    if (hasErrors(found)) {
      focusFirstError(FIELD_IDS, found);
      return;
    }
    const details = acceptInput(invite, name, password);
    acceptInvite.mutate(
      { token, details },
      {
        onSuccess: () => {
          showToast(t("invite.joined", { workspace }));
          navigate("/inbox/unassigned");
        },
      },
    );
  }

  let description = t("invite.newAccountDescription");
  let submitLabel = t("invite.join", { workspace });
  if (invite.hasAccount) {
    description = t("invite.existingAccountDescription");
    submitLabel = t("invite.signInAndJoin");
  }

  return (
    <AuthCard title={t("invite.title", { inviter: firstName(invite.inviterName), workspace })} description={description}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput type="email" label={t("invite.email")} value={invite.email} disabled autoComplete="username" />
        {invite.hasAccount ? null : (
          <TextInput
            id={FIELD_IDS.name}
            label={t("invite.name")}
            value={name}
            error={errors.name}
            required
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
          />
        )}
        <PasswordField invite={invite} password={password} error={errors.password} onChange={setPassword} />
        {acceptInvite.isError ? <InlineMessage tone="error">{errorMessage(acceptInvite.error, t("invite.failed"))}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={acceptInvite.isPending} className="w-full">
          {submitLabel}
        </Button>
      </form>
    </AuthCard>
  );
}

interface PasswordFieldProps {
  invite: Invite;
  password: string;
  error: string | undefined;
  onChange: (password: string) => void;
}

/** A new password with its rules, or the existing account's password with a way to reset it. */
function PasswordField({ invite, password, error, onChange }: PasswordFieldProps) {
  const { t } = useTranslation("account");

  if (invite.hasAccount) {
    return (
      <div className="flex flex-col gap-1.5">
        <TextInput
          id={FIELD_IDS.password}
          type="password"
          label={t("invite.password")}
          value={password}
          error={error}
          required
          autoComplete="current-password"
          onChange={(event) => onChange(event.target.value)}
        />
        <Link
          to="/forgot-password"
          state={handOverEmail(invite.email)}
          className={cx("relative self-start text-[13px] font-medium text-brand-ink hover:underline", phoneTapHeight)}
        >
          {t("invite.forgotPassword")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <TextInput
        id={FIELD_IDS.password}
        type="password"
        label={t("invite.password")}
        value={password}
        error={error}
        required
        autoComplete="new-password"
        onChange={(event) => onChange(event.target.value)}
      />
      <PasswordRules password={password} />
    </div>
  );
}
