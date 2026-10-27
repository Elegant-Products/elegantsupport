import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "../../../shared/types";
import { useUpdateProfile } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { useLeaveGuard } from "../../components/leave-guard";
import { Panel } from "../../components/layout";
import { useToast } from "../../components/toast";
import { errorMessage, focusField } from "../../lib/validation";
import { ProfilePhoto } from "./profile-photo";
import { FormFooter } from "./settings-parts";

const NAME_FIELD_ID = "profile-name";
const NAME_MAX_LENGTH = 80;
const JOB_TITLE_MAX_LENGTH = 60;

/** The photo, name and job title. The photo saves as soon as it's picked; the name and job title save with Save. */
export function ProfileDetails({ profile }: { profile: Profile }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const updateProfile = useUpdateProfile();
  const [name, setName] = useState(profile.name);
  const [jobTitle, setJobTitle] = useState(profile.jobTitle);
  const [nameError, setNameError] = useState<string | null>(null);
  const isDirty = name.trim() !== profile.name || jobTitle.trim() !== profile.jobTitle;
  const { leaveDialog } = useLeaveGuard(isDirty);

  function findNameError(value: string): string | null {
    if (value.trim() === "") {
      return t("details.nameRequired");
    }
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findNameError(name);
    setNameError(error);
    if (error) {
      focusField(NAME_FIELD_ID);
      return;
    }
    updateProfile.mutate({ name: name.trim(), jobTitle: jobTitle.trim() }, { onSuccess: () => showToast(t("details.saved")) });
  }

  const saveError = errorMessage(updateProfile.error, t("common:states.saveFailed"));

  return (
    <Panel title={t("details.title")} description={t("details.description")}>
      <ProfilePhoto profile={profile} />
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 @lg:grid-cols-2">
          <TextInput
            id={NAME_FIELD_ID}
            label={t("details.name")}
            required
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            error={nameError}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
            onBlur={() => setNameError(findNameError(name))}
          />
          <TextInput
            label={t("details.jobTitle")}
            hint={t("details.jobTitleHint")}
            placeholder={t("details.jobTitlePlaceholder")}
            autoComplete="organization-title"
            maxLength={JOB_TITLE_MAX_LENGTH}
            value={jobTitle}
            onChange={(event) => setJobTitle(event.target.value)}
          />
        </div>
        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={updateProfile.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
        {leaveDialog}
      </form>
    </Panel>
  );
}
