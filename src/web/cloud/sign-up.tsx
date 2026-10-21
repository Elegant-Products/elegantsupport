import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Check, Circle } from "lucide-react";
import type { DataRegion } from "../../shared/types";
import { Button } from "../components/button";
import { ChoiceGroup } from "../components/choice-group";
import { TextInput } from "../components/fields";
import { InlineMessage } from "../components/states";
import { focusFirstError, hasErrors, isValidEmail } from "../lib/validation";
import { AuthCard } from "../screens/auth/auth-card";
import { useSignUp } from "./queries";

type FieldName = "name" | "email" | "password" | "workspaceName" | "region";

/** The element that gets focus for each field, in the order the fields appear on screen. The region field focuses its first card. */
const focusTargetIds: Record<FieldName, string> = {
  name: "sign-up-name",
  email: "sign-up-email",
  password: "sign-up-password",
  workspaceName: "sign-up-workspace-name",
  region: "sign-up-region-us",
};

type FieldErrors = Partial<Record<FieldName, string>>;

interface SignUpValues {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
  region: DataRegion | null;
}

const MIN_PASSWORD_LENGTH = 10;

interface PasswordRule {
  id: "length" | "number" | "letter";
  met: boolean;
}

function checkPasswordRules(password: string): PasswordRule[] {
  return [
    { id: "length", met: password.length >= MIN_PASSWORD_LENGTH },
    { id: "number", met: /\d/.test(password) },
    { id: "letter", met: /[a-z]/i.test(password) },
  ];
}

function allRulesMet(password: string): boolean {
  return checkPasswordRules(password).every((rule) => rule.met);
}

function findErrors(values: SignUpValues, t: TFunction): FieldErrors {
  const errors: FieldErrors = {};
  if (values.name.trim() === "") {
    errors.name = t("cloud:signUp.errors.name");
  }
  if (!isValidEmail(values.email)) {
    errors.email = t("cloud:signUp.errors.email");
  }
  if (!allRulesMet(values.password)) {
    errors.password = t("cloud:signUp.errors.password", { min: MIN_PASSWORD_LENGTH });
  }
  if (values.workspaceName.trim() === "") {
    errors.workspaceName = t("cloud:signUp.errors.workspaceName");
  }
  if (values.region === null) {
    errors.region = t("cloud:signUp.errors.region");
  }
  return errors;
}

/** Create a cloud workspace. This page sits outside the app frame. */
export function SignUpPage() {
  const { t } = useTranslation("cloud");
  const navigate = useNavigate();
  const signUp = useSignUp();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [region, setRegion] = useState<DataRegion | null>(null);
  const [triedToSubmit, setTriedToSubmit] = useState(false);

  const values: SignUpValues = { name, email, password, workspaceName, region };
  // Problems appear after the first Submit and then follow what the person types.
  const errors: FieldErrors = triedToSubmit ? findErrors(values, t) : {};

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    const foundErrors = findErrors(values, t);
    if (hasErrors(foundErrors)) {
      focusFirstError(focusTargetIds, foundErrors);
      return;
    }
    if (region === null) {
      return; // Already reported above; this narrows the type for the call below.
    }
    const input = { name: name.trim(), email: email.trim(), password, workspaceName: workspaceName.trim(), region };
    signUp.mutate(input, { onSuccess: () => navigate("/inbox/unassigned") });
  }

  return (
    <AuthCard title={t("signUp.title")} description={t("signUp.description")} width="wide">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={focusTargetIds.name}
          label={t("signUp.name")}
          value={name}
          error={errors.name}
          required
          autoComplete="name"
          onChange={(event) => setName(event.target.value)}
        />
        <TextInput
          id={focusTargetIds.email}
          type="email"
          label={t("signUp.email")}
          value={email}
          error={errors.email}
          required
          autoComplete="email"
          onChange={(event) => setEmail(event.target.value)}
        />
        <div className="flex flex-col gap-2">
          <TextInput
            id={focusTargetIds.password}
            type="password"
            label={t("signUp.password")}
            value={password}
            error={errors.password}
            required
            autoComplete="new-password"
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordRules password={password} />
        </div>
        <TextInput
          id={focusTargetIds.workspaceName}
          label={t("signUp.workspaceName")}
          hint={t("signUp.workspaceNameHint")}
          value={workspaceName}
          error={errors.workspaceName}
          required
          autoComplete="organization"
          onChange={(event) => setWorkspaceName(event.target.value)}
        />
        <RegionChoice region={region} error={errors.region} onChange={setRegion} />

        {signUp.isError ? <InlineMessage tone="error">{signUp.error.message}</InlineMessage> : null}
        <Button type="submit" variant="primary" loading={signUp.isPending} className="w-full">
          {t("signUp.submit")}
        </Button>
      </form>

      <p className="text-center text-[13px] text-muted">
        {t("signUp.haveAccount")}{" "}
        <Link to="/sign-in" className="font-medium text-brand-ink hover:underline">
          {t("signUp.signInLink")}
        </Link>
      </p>
    </AuthCard>
  );
}

function PasswordRules({ password }: { password: string }) {
  const { t } = useTranslation("cloud");
  const rules = checkPasswordRules(password);

  return (
    <ul aria-label={t("signUp.passwordRules.label")} className="flex flex-col gap-1">
      {rules.map((rule) => {
        const textColour = rule.met ? "text-success" : "text-muted";
        return (
          <li key={rule.id} className={`flex items-center gap-2 text-[13px] ${textColour}`}>
            {rule.met ? <Check className="size-4" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
            {t(`signUp.passwordRules.${rule.id}`, { min: MIN_PASSWORD_LENGTH })}
            <span className="sr-only">{rule.met ? t("signUp.passwordRules.met") : t("signUp.passwordRules.notMet")}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---------- Data region ----------

const regions: DataRegion[] = ["us", "eu"];

function RegionChoice({ region, error, onChange }: { region: DataRegion | null; error: string | undefined; onChange: (region: DataRegion) => void }) {
  const { t } = useTranslation("cloud");
  const options = regions.map((value) => ({
    value,
    label: t(`signUp.region.names.${value}`),
    description: t(`signUp.region.details.${value}`),
  }));

  return (
    <ChoiceGroup
      id="sign-up-region"
      label={t("signUp.region.label")}
      hint={t("signUp.region.hint")}
      error={error}
      required
      layout="grid"
      value={region}
      options={options}
      onChange={onChange}
    />
  );
}
