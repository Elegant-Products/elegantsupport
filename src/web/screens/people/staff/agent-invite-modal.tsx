import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Id, Role } from "../../../../shared/types";
import { useInviteAgent } from "../../../api/queries";
import { TextInput } from "../../../components/fields";
import { Select } from "../../../components/select";
import { FormModalFooter, Modal } from "../../../components/modal";
import { InlineMessage } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { focusField, isValidEmail, splitSaveError } from "../../../lib/validation";
import { assignableRoleOptions, DEFAULT_INVITE_ROLE_ID } from "./roles";

const EMAIL_FIELD_ID = "invite-email";
const ROLE_FIELD_ID = "invite-role";
const FORM_ID = "invite-agent-form";
const ALREADY_ON_TEAM = 409;

export function InviteAgentModal({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const inviteAgent = useInviteAgent();
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState<Id>(DEFAULT_INVITE_ROLE_ID);
  const [emailError, setEmailError] = useState<string | undefined>(undefined);

  function findEmailError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("agents.invite.emailRequired");
    }
    if (!isValidEmail(value)) {
      return t("agents.invite.emailInvalid");
    }
    return undefined;
  }

  function changeEmail(value: string) {
    setEmail(value);
    setEmailError(undefined);
    inviteAgent.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findEmailError(email);
    setEmailError(error);
    if (error) {
      focusField(EMAIL_FIELD_ID);
      return;
    }
    const trimmedEmail = email.trim();
    inviteAgent.mutate(
      { email: trimmedEmail, roleId },
      {
        onSuccess: () => {
          showToast(t("agents.invite.sent", { email: trimmedEmail }));
          onClose();
        },
      },
    );
  }

  // "Already on your team" belongs to the email field. Any other failure goes under the form.
  const saveError = splitSaveError(inviteAgent.error, ALREADY_ON_TEAM, t("common:states.saveFailed"));
  const emailFieldError = emailError ?? saveError.fieldError;
  const hasUnsavedInput = email.trim() !== "";

  return (
    <Modal
      open
      onClose={onClose}
      hasUnsavedInput={hasUnsavedInput}
      title={t("agents.invite.title")}
      description={t("agents.invite.description")}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={t("agents.invite.submit")} loading={inviteAgent.isPending} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={EMAIL_FIELD_ID}
          type="email"
          label={t("agents.invite.email")}
          placeholder={t("agents.invite.emailPlaceholder")}
          required
          value={email}
          error={emailFieldError}
          onChange={(event) => changeEmail(event.target.value)}
          onBlur={() => setEmailError(findEmailError(email))}
        />
        <Select id={ROLE_FIELD_ID} label={t("agents.invite.role")} options={assignableRoleOptions(roles, t)} value={roleId} onChange={setRoleId} />
        {saveError.formError ? <InlineMessage tone="error">{saveError.formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
