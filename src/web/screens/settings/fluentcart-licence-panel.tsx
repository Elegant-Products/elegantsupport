import { useTranslation } from "react-i18next";
import type { FluentCartSettings } from "../../../shared/types";
import { useSaveLicenceActions } from "../../api/queries";
import { Panel } from "../../components/layout";
import { InlineMessage } from "../../components/states";
import { Switch } from "../../components/toggles";
import { errorMessage } from "../../lib/validation";

/** Let the team change licences: off until someone who manages settings turns it on for this store. */
export function LicenceActionsPanel({ settings }: { settings: FluentCartSettings }) {
  const { t } = useTranslation("stores");
  const saveLicenceActions = useSaveLicenceActions();
  const saveError = errorMessage(saveLicenceActions.error, t("common:states.saveFailed"));
  return (
    <Panel title={t("fluentCart.licenceActions.title")}>
      <Switch
        checked={settings.licenceActions}
        onChange={(allowed) => saveLicenceActions.mutate(allowed)}
        disabled={saveLicenceActions.isPending}
        label={t("fluentCart.licenceActions.label")}
        description={t("fluentCart.licenceActions.description")}
      />
      <p className="text-[13px] text-muted">{t("fluentCart.licenceActions.permissions")}</p>
      {saveError ? <InlineMessage tone="error">{saveError}</InlineMessage> : null}
    </Panel>
  );
}
