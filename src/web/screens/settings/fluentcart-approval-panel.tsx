import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { normalizeStoreUrl, storeNameOf } from "../../../shared/stores";
import type { FluentCartSettings } from "../../../shared/types";
import { useStartFluentCartApproval, useWidgetSettings, useWorkspace } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { TextInput } from "../../components/fields";
import { Panel } from "../../components/layout";
import { InlineMessage } from "../../components/states";
import { prepareApproval } from "../../lib/fluentcart-approval";
import { errorMessage } from "../../lib/validation";

/**
 * Connect by approving in WordPress: the store's address, then its own Authorize
 * Application screen. The WordPress plugin's Connect FluentCart button opens this page with
 * ?store= and ?workspace_key=, so a site's store and its widget go to the same workspace.
 */
export function ApprovalPanel({ settings, onEnterPassword }: { settings: FluentCartSettings; onEnterPassword: () => void }) {
  const { t } = useTranslation("stores");
  const [query] = useSearchParams();
  const [storeUrl, setStoreUrl] = useState(query.get("store") ?? settings.storeUrl);
  const [addressError, setAddressError] = useState<string>();
  const start = useStartFluentCartApproval();
  const workspace = useWorkspace();
  const widget = useWidgetSettings();

  // Back from WordPress with the browser's Back button, which may restore the page as it was left.
  const { reset } = start;
  useEffect(() => {
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, [reset]);

  const askedFor = query.get("workspace_key");
  const isOtherWorkspace = askedFor !== null && widget.data !== undefined && widget.data.embedKey !== askedFor;
  // Wait until both are known, so nobody leaves for WordPress from the wrong workspace.
  const isChecking = workspace.data === undefined || (askedFor !== null && widget.data === undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = normalizeStoreUrl(storeUrl);
    if (address === null) {
      setAddressError(t("fluentCart.connection.storeUrlInvalid"));
      return;
    }
    const currentWorkspace = workspace.data;
    if (!currentWorkspace) {
      return;
    }
    start.mutate(address, {
      onSuccess: (approval) => {
        if (approval.approvalUrl !== null) {
          window.location.assign(prepareApproval(approval.approvalUrl, currentWorkspace, address));
        }
      },
    });
  }

  let status = t("fluentCart.notConnected");
  let submitLabel = t("fluentCart.connect");
  if (settings.connected) {
    status = t("fluentCart.connectedAs", { store: storeNameOf(settings.storeUrl), username: settings.username });
    submitLabel = t("fluentCart.approval.again");
  }

  const problem = start.data?.problem ?? null;
  const failure = problem ? t(`fluentCart.approval.problems.${problem}`) : errorMessage(start.error, t("fluentCart.approval.startFailed"));
  // Found the screen: the browser is on its way there, so the button stays busy.
  const isLeaving = start.data !== undefined && problem === null;

  return (
    <form noValidate onSubmit={submit}>
      <Panel title={t("fluentCart.connection.title")} description={status}>
        {isOtherWorkspace ? (
          <Callout tone="warn" title={t("fluentCart.approval.switchTitle")}>
            {t("fluentCart.approval.switchBody", { workspace: workspace.data?.name ?? "" })}
          </Callout>
        ) : null}
        <TextInput
          id="fluentcart-approval-store"
          type="url"
          inputMode="url"
          autoComplete="url"
          label={t("fluentCart.connection.storeUrl")}
          hint={t("fluentCart.connection.storeUrlHint")}
          placeholder="https://"
          required
          value={storeUrl}
          error={addressError}
          onChange={(event) => {
            setStoreUrl(event.target.value);
            setAddressError(undefined);
            start.reset();
          }}
        />
        <p className="text-[13px] text-muted">{t("fluentCart.approval.explain")}</p>
        {failure ? <InlineMessage tone="error">{failure}</InlineMessage> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" loading={start.isPending || isLeaving} disabled={isChecking || isOtherWorkspace}>
            {submitLabel}
          </Button>
          <Button variant="ghost" onClick={onEnterPassword}>
            {t("fluentCart.approval.enterPassword")}
          </Button>
        </div>
      </Panel>
    </form>
  );
}
