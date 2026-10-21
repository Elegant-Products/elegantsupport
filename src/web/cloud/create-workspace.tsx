import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { DataRegion } from "../../shared/types";
import { Button } from "../components/button";
import { Callout } from "../components/callout";
import { TextInput } from "../components/fields";
import { InlineMessage, Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { errorMessage, focusField } from "../lib/validation";
import { formatMoney } from "../lib/format";
import { AuthCard } from "../screens/auth/auth-card";
import { useCreateWorkspace, useTrialEligibility } from "./queries";
import { RegionChoice } from "./region-choice";

const NAME_FIELD_ID = "new-workspace-name";
const REGION_FIELD_ID = "new-workspace-region";
const NAME_MAX_LENGTH = 60;
const PRICE_PER_MONTH = 49;

/**
 * /workspaces/new: create another workspace on the same account. Only the
 * account's first workspace gets a free trial, so this says up front whether
 * the new one starts a trial or is billed from today.
 */
export function CreateWorkspacePage() {
  const { t } = useTranslation("cloud");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createWorkspace = useCreateWorkspace();

  const [name, setName] = useState("");
  const [region, setRegion] = useState<DataRegion | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | undefined>(undefined);

  function checkName(value: string): string | null {
    if (value.trim() === "") {
      return t("workspaces.errors.nameRequired");
    }
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const foundNameError = checkName(name);
    const foundRegionError = region === null ? t("signUp.errors.region") : undefined;
    setNameError(foundNameError);
    setRegionError(foundRegionError);
    if (foundNameError) {
      focusField(NAME_FIELD_ID);
      return;
    }
    if (region === null) {
      focusField(`${REGION_FIELD_ID}-us`);
      return;
    }
    createWorkspace.mutate(
      { name: name.trim(), region },
      {
        onSuccess: (created) => {
          showToast(t("workspaces.created", { name: created.name }));
          navigate("/inbox/unassigned");
        },
      },
    );
  }

  const saveError = createWorkspace.isError ? errorMessage(createWorkspace.error, t("workspaces.errors.createFailed")) : null;

  return (
    <AuthCard title={t("workspaces.newTitle")} description={t("workspaces.newDescription")} width="wide">
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("workspaces.name")}
          placeholder={t("workspaces.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value);
            if (nameError) {
              setNameError(checkName(event.target.value));
            }
          }}
          onBlur={() => setNameError(checkName(name))}
        />
        <RegionChoice
          id={REGION_FIELD_ID}
          region={region}
          error={regionError}
          onChange={(value) => {
            setRegion(value);
            setRegionError(undefined);
          }}
        />
        <BillingNote />
        {saveError ? <InlineMessage tone="error">{saveError}</InlineMessage> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={() => navigate(-1)}>{t("common:actions.cancel")}</Button>
          <Button type="submit" variant="primary" loading={createWorkspace.isPending}>
            {t("workspaces.createButton")}
          </Button>
        </div>
      </form>
    </AuthCard>
  );
}

/** Trial or paid from today, decided by whether the account has used its one trial. */
function BillingNote() {
  const { t } = useTranslation("cloud");
  const eligibility = useTrialEligibility();
  const price = formatMoney(PRICE_PER_MONTH);

  if (eligibility.isPending) {
    return <Skeleton className="h-14 w-full" />;
  }
  if (eligibility.isError || !eligibility.data) {
    return <Callout tone="info">{t("workspaces.billing.unknown", { price })}</Callout>;
  }
  if (eligibility.data.eligible) {
    return <Callout tone="info">{t("workspaces.billing.trial", { price })}</Callout>;
  }
  return <Callout tone="info">{t("workspaces.billing.paid", { price, workspace: eligibility.data.usedOn })}</Callout>;
}
