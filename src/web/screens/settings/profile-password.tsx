import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { isStrongPassword } from "../../../shared/passwords";
import { ApiError } from "../../api";
import { useChangePassword } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { useLeaveGuard } from "../../components/leave-guard";
import { Panel } from "../../components/layout";
import { PasswordRules } from "../auth/password-rules";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { FormFooter } from "./settings-parts";

type PasswordField = "current" | "next" | "confirm";
type PasswordValues = Record<PasswordField, string>;
type PasswordErrors = Partial<Record<PasswordField, string | null>>;

/** In the order the fields appear, so the first error gets the focus. */
const FIELD_IDS: Record<PasswordField, string> = {
  current: "password-current",
  next: "password-new",
  confirm: "password-confirm",
};

const EMPTY: PasswordValues = { current: "", next: "", confirm: "" };

/** The server says 403 when the current password is wrong. */
function isWrongCurrentPassword(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Current, new and confirm, with the rules ticked off under the new one. The fields clear once it's changed. */
export function ProfilePassword() {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const changePassword = useChangePassword();
  const [values, setValues] = useState<PasswordValues>(EMPTY);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const isDirty = values.current !== "" || values.next !== "" || values.confirm !== "";
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findErrors(): PasswordErrors {
    const found: PasswordErrors = {};
    if (values.current === "") {
      found.current = t("password.currentRequired");
    }
    if (!isStrongPassword(values.next)) {
      found.next = t("password.rulesNotMet");
    }
    if (values.confirm !== values.next) {
      found.confirm = t("password.mismatch");
    }
    return found;
  }

  function change(field: PasswordField, value: string) {
    setValues({ ...values, [field]: value });
    setErrors({ ...errors, [field]: null });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = findErrors();
    setErrors(found);
    if (hasErrors(found)) {
      focusFirstError(FIELD_IDS, found);
      return;
    }
    changePassword.mutate(
      { currentPassword: values.current, newPassword: values.next },
      {
        onSuccess: () => {
          setValues(EMPTY);
          showToast(t("password.changed"));
        },
        onError: (error) => {
          if (isWrongCurrentPassword(error)) {
            const wrong = { current: errorMessage(error, t("password.currentRequired")) };
            setErrors(wrong);
            focusFirstError(FIELD_IDS, wrong);
          }
        },
      },
    );
  }

  let formError: string | null = null;
  if (changePassword.isError && !isWrongCurrentPassword(changePassword.error)) {
    formError = errorMessage(changePassword.error, t("common:states.saveFailed"));
  }

  return (
    <Panel title={t("password.title")} description={t("password.description")}>
      <form noValidate onSubmit={submit} className="flex max-w-md flex-col gap-4">
        <TextInput
          id={FIELD_IDS.current}
          type="password"
          label={t("password.current")}
          autoComplete="current-password"
          required
          value={values.current}
          error={errors.current}
          onChange={(event) => change("current", event.target.value)}
        />
        <div className="flex flex-col gap-2">
          <TextInput
            id={FIELD_IDS.next}
            type="password"
            label={t("password.new")}
            autoComplete="new-password"
            required
            value={values.next}
            error={errors.next}
            onChange={(event) => change("next", event.target.value)}
          />
          <PasswordRules password={values.next} />
        </div>
        <TextInput
          id={FIELD_IDS.confirm}
          type="password"
          label={t("password.confirm")}
          autoComplete="new-password"
          required
          value={values.confirm}
          error={errors.confirm}
          onChange={(event) => change("confirm", event.target.value)}
        />
        <FormFooter error={formError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={changePassword.isPending}>
            {t("password.submit")}
          </Button>
        </FormFooter>
        {leaveDialog}
      </form>
    </Panel>
  );
}
