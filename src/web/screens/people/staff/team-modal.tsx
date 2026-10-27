import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Agent, Id, Team } from "../../../../shared/types";
import { useAgents, useSaveTeam } from "../../../api/queries";
import { Avatar } from "../../../components/badges";
import { Textarea, TextInput } from "../../../components/fields";
import { FormModalFooter, Modal } from "../../../components/modal";
import { MultiSelect, type SelectOption } from "../../../components/select";
import { InlineMessage } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { agentAvatar } from "../../../lib/agent-avatar";
import { focusField, splitSaveError } from "../../../lib/validation";

const NAME_FIELD_ID = "team-name";
const FORM_ID = "team-form";
const NAME_MAX_LENGTH = 40;
const DESCRIPTION_MAX_LENGTH = 140;
const NAME_TAKEN = 409;

function memberOptions(agents: Agent[]): SelectOption<Id>[] {
  const options: SelectOption<Id>[] = [];
  for (const agent of agents) {
    options.push({ value: agent.id, label: agent.name, description: agent.email, icon: <Avatar {...agentAvatar(agent)} size={20} /> });
  }
  return options;
}

/** Creates a team, or edits one when `team` is given. */
export function TeamModal({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const agents = useAgents();
  const saveTeam = useSaveTeam();
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const [memberIds, setMemberIds] = useState<Id[]>(team?.memberIds ?? []);
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  const isEditing = team !== null;

  function findNameError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("teams.modal.nameRequired");
    }
    return undefined;
  }

  function changeName(value: string) {
    setName(value);
    setNameError(undefined);
    saveTeam.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findNameError(name);
    setNameError(error);
    if (error) {
      focusField(NAME_FIELD_ID);
      return;
    }
    saveTeam.mutate(
      { id: team?.id, name, description, memberIds },
      {
        onSuccess: () => {
          showToast(isEditing ? t("teams.modal.updated") : t("teams.modal.created"));
          onClose();
        },
      },
    );
  }

  // "Name already used" belongs to the name field. Any other failure goes under the form.
  const saveError = splitSaveError(saveTeam.error, NAME_TAKEN, t("common:states.saveFailed"));
  const nameFieldError = nameError ?? saveError.fieldError;

  const hasUnsavedInput = name !== (team?.name ?? "") || description !== (team?.description ?? "") || memberIds.join(",") !== (team?.memberIds ?? []).join(",");
  const title = isEditing ? t("teams.modal.editTitle") : t("teams.modal.newTitle");
  const submitLabel = isEditing ? t("common:actions.save") : t("teams.modal.create");

  return (
    <Modal
      open
      onClose={onClose}
      hasUnsavedInput={hasUnsavedInput}
      title={title}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={submitLabel} loading={saveTeam.isPending} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("teams.modal.name")}
          placeholder={t("teams.modal.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={name}
          error={nameFieldError}
          onChange={(event) => changeName(event.target.value)}
          onBlur={() => setNameError(findNameError(name))}
        />
        <Textarea
          label={t("teams.modal.description")}
          placeholder={t("teams.modal.descriptionPlaceholder")}
          rows={3}
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <MultiSelect
          label={t("teams.modal.members")}
          placeholder={t("teams.modal.membersPlaceholder")}
          options={memberOptions(agents.data ?? [])}
          values={memberIds}
          disabled={!agents.data}
          onChange={setMemberIds}
        />
        {saveError.formError ? <InlineMessage tone="error">{saveError.formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
