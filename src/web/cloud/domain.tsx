import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { SectionPage } from "../components/section-layout";
import type { TFunction } from "i18next";
import type { CustomDomain } from "../../shared/types";
import { Badge, type BadgeTone } from "../components/badges";
import { Button, ButtonLink } from "../components/button";
import { TextInput } from "../components/fields";
import { CopyField, DetailList, Panel } from "../components/layout";
import { ConfirmDialog } from "../components/modal";
import { InlineMessage, SectionError, Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { errorMessage, focusField, isValidHostname } from "../lib/validation";
import { useCustomDomain, useDataRegion, useRemoveCustomDomain, useSetCustomDomain } from "./queries";

/** Settings > Help centre domain: where your data lives, and the address your help centre uses. */
export function DomainSettings() {
  const { t } = useTranslation("cloud");
  const helpCentreSettings = (
    <ButtonLink to="/settings/help-centre" size="small">
      {t("domain.helpCentreSettings")}
    </ButtonLink>
  );
  return (
    <SectionPage title={t("domain.title")} description={t("domain.description")} actions={helpCentreSettings}>
      <RegionPanel />
      <CustomDomainPanel />
    </SectionPage>
  );
}

// ---------- Data region ----------

function RegionPanel() {
  const { t } = useTranslation("cloud");
  const region = useDataRegion();

  return (
    <Panel title={t("domain.region.title")}>
      {region.isPending ? <Skeleton className="h-12" /> : null}
      {region.isError ? <SectionError what={t("domain.region.title")} onRetry={() => void region.refetch()} retrying={region.isFetching} /> : null}
      {region.data ? (
        <>
          <DetailList items={[{ label: t("domain.region.stored"), value: t(`domain.region.names.${region.data}`) }]} />
          <p className="text-[13px] text-muted">{t("domain.region.fixedNote")}</p>
        </>
      ) : null}
    </Panel>
  );
}

// ---------- Custom domain ----------

function CustomDomainPanel() {
  const { t } = useTranslation("cloud");
  const domain = useCustomDomain();

  return (
    <Panel title={t("domain.custom.title")} description={t("domain.custom.description")}>
      {domain.isPending ? <Skeleton className="h-24" /> : null}
      {domain.isError ? <SectionError what={t("domain.custom.title")} onRetry={() => void domain.refetch()} retrying={domain.isFetching} /> : null}
      {domain.data && domain.data.status === "not_set" ? <DomainForm /> : null}
      {domain.data && domain.data.status !== "not_set" ? <DomainDetails domain={domain.data} /> : null}
    </Panel>
  );
}

const HOSTNAME_FIELD_ID = "custom-domain-hostname";

function hostnameError(value: string, t: TFunction): string | null {
  const hostname = value.trim();
  if (hostname === "") {
    return t("cloud:domain.custom.errors.required");
  }
  if (hostname.includes("/") || hostname.includes(":")) {
    return t("cloud:domain.custom.errors.noScheme");
  }
  if (!isValidHostname(hostname)) {
    return t("cloud:domain.custom.errors.invalid");
  }
  return null;
}

function DomainForm() {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const setDomain = useSetCustomDomain();
  const [hostname, setHostname] = useState("");
  const [error, setError] = useState<string | null>(null);

  function checkHostname() {
    setError(hostnameError(hostname, t));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = hostnameError(hostname, t);
    setError(problem);
    if (problem) {
      focusField(HOSTNAME_FIELD_ID);
      return;
    }
    setDomain.mutate(hostname.trim(), {
      onSuccess: () => showToast(t("domain.custom.saved")),
    });
  }

  const saveError = errorMessage(setDomain.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col items-start gap-4">
      <TextInput
        id={HOSTNAME_FIELD_ID}
        label={t("domain.custom.hostname")}
        hint={t("domain.custom.hostnameHint")}
        placeholder={t("domain.custom.hostnamePlaceholder")}
        value={hostname}
        error={error}
        autoComplete="off"
        fieldClassName="w-full max-w-md"
        onChange={(event) => setHostname(event.target.value)}
        onBlur={checkHostname}
      />
      {saveError ? <InlineMessage tone="error">{saveError}</InlineMessage> : null}
      <Button type="submit" variant="primary" loading={setDomain.isPending}>
        {t("domain.custom.save")}
      </Button>
    </form>
  );
}

const statusTones: Record<CustomDomain["status"], BadgeTone> = { not_set: "neutral", pending_dns: "warn", issuing_certificate: "info", active: "success" };

function DomainDetails({ domain }: { domain: CustomDomain }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const removeDomain = useRemoveCustomDomain();
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const hostname = domain.hostname ?? "";

  function closeConfirm() {
    removeDomain.reset();
    setConfirmingRemove(false);
  }

  function removeNow() {
    removeDomain.mutate(undefined, {
      onSuccess: () => {
        setConfirmingRemove(false);
        showToast(t("domain.custom.removed"));
      },
    });
  }

  const removeError = errorMessage(removeDomain.error, t("common:states.saveFailed"));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[15px] font-semibold text-ink">{hostname}</p>
          <Badge tone={statusTones[domain.status]}>{t(`domain.custom.statuses.${domain.status}`)}</Badge>
        </div>
        <Button variant="danger" onClick={() => setConfirmingRemove(true)}>
          {t("domain.custom.remove")}
        </Button>
      </div>
      <p role="status" className="text-[13px] text-muted">
        {t(`domain.custom.statusHelp.${domain.status}`, { hostname })}
      </p>
      <div className="flex flex-col gap-3 rounded-control border border-line p-4">
        <p className="font-medium text-ink">{t("domain.custom.dnsTitle")}</p>
        <p className="text-[13px] text-muted">{t("domain.custom.dnsBody")}</p>
        <CopyField label={t("domain.custom.dnsName")} value={hostname} />
        <CopyField label={t("domain.custom.dnsTarget")} value={domain.cnameTarget} />
      </div>
      <ConfirmDialog
        open={confirmingRemove}
        onClose={closeConfirm}
        onConfirm={removeNow}
        title={t("domain.custom.confirmTitle", { hostname })}
        body={t("domain.custom.confirmBody")}
        confirmLabel={t("domain.custom.remove")}
        danger
        loading={removeDomain.isPending}
        error={removeError}
      />
    </div>
  );
}

/** Under the help centre's address in Settings → Help centre: the address is changed here, with a custom domain. */
export function HelpCentreDomainLink() {
  const { t } = useTranslation("cloud");
  return (
    <p className="text-[13px] text-muted">
      {t("domain.helpCentreAddress")}{" "}
      <ButtonLink to="/settings/domain" size="small" variant="ghost">
        {t("settings.domain")}
      </ButtonLink>
    </p>
  );
}
