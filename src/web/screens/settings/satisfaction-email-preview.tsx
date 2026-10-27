import { useTranslation } from "react-i18next";
import type { SatisfactionScore, SatisfactionSettings, Workspace } from "../../../shared/types";
import { SATISFACTION_SCORES } from "../../../shared/satisfaction";
import { useWorkspace } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { Callout } from "../../components/callout";
import { scoreIcons } from "../../components/rating-badge";
import { SectionError, Skeleton } from "../../components/states";
import { devToolsAvailable } from "../../lib/dev-tools";
import { firstName } from "../../lib/format";

/** The example ticket the preview email is about. */
const SAMPLE_TICKET_NUMBER = 1034;

/**
 * The rating email as a customer receives it, following the form as it's
 * edited. Like the widget, it always looks light and uses the workspace's
 * brand colour. Sticky beside the form on wide screens.
 */
export function SatisfactionEmailPreview({ settings }: { settings: SatisfactionSettings }) {
  const { t } = useTranslation("satisfaction");
  const workspace = useWorkspace();

  return (
    <aside className="flex min-w-0 flex-col gap-3 @3xl:sticky @3xl:top-6">
      <h2 className="text-[15px] font-semibold">{t("preview.title")}</h2>
      {settings.enabled ? null : <Callout tone="info">{t("preview.off")}</Callout>}
      {workspace.isPending ? <Skeleton className="h-[420px] w-full" /> : null}
      {workspace.isError ? <SectionError what={t("preview.title")} onRetry={() => void workspace.refetch()} retrying={workspace.isFetching} /> : null}
      {workspace.data ? (
        <div className="rounded-panel border border-line bg-widget-page p-4">
          <SampleEmail settings={settings} workspace={workspace.data} />
        </div>
      ) : null}
      <p className="text-[13px] text-muted">
        {t("preview.widgetHint")}{" "}
        {devToolsAvailable ? (
          <ButtonLink to="/dev/widget" size="small" variant="ghost">
            {t("preview.widgetLink")}
          </ButtonLink>
        ) : null}
      </p>
    </aside>
  );
}

function SampleEmail({ settings, workspace }: { settings: SatisfactionSettings; workspace: Workspace }) {
  const { t } = useTranslation("satisfaction");
  const customerName = t("email.sampleCustomer");
  let closing = t("email.oneClick");
  if (settings.askForComment) {
    closing = t("email.oneClickWithComment");
  }

  return (
    <div className="overflow-hidden rounded-lg border border-widget-line bg-widget-bg text-widget-text">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-widget-line bg-widget-sunken px-4 py-3 text-xs">
        <dt className="text-widget-muted">{t("email.from")}</dt>
        <dd className="min-w-0 truncate">{workspace.name}</dd>
        <dt className="text-widget-muted">{t("email.to")}</dt>
        <dd className="min-w-0 truncate">{customerName}</dd>
        <dt className="text-widget-muted">{t("email.subject")}</dt>
        <dd className="min-w-0 font-medium break-words">{t("email.subjectLine", { number: SAMPLE_TICKET_NUMBER })}</dd>
      </dl>
      <div className="flex flex-col gap-3 px-5 py-5 text-[13px] leading-relaxed">
        <p>{t("email.greeting", { name: firstName(customerName) })}</p>
        <p>{t("email.intro", { subject: t("email.sampleTicket") })}</p>
        <p className="text-sm font-semibold break-words">{settings.question}</p>
        <div className="flex flex-wrap gap-2">
          {SATISFACTION_SCORES.map((score) => (
            <EmailChoice key={score} score={score} brandColor={workspace.brandColor} />
          ))}
        </div>
        <p className="text-widget-muted">{closing}</p>
        <p className="border-t border-widget-line pt-3 text-xs text-widget-muted">
          {t("email.footer", { workspace: workspace.name, number: SAMPLE_TICKET_NUMBER })}
        </p>
      </div>
    </div>
  );
}

/** One of the email's three links, drawn as a button. In the real email each one records the rating with one click. */
function EmailChoice({ score, brandColor }: { score: SatisfactionScore; brandColor: string }) {
  const { t } = useTranslation("satisfaction");
  const Icon = scoreIcons[score];
  return (
    <span
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium"
      style={{ borderColor: brandColor, color: brandColor }}
    >
      <Icon className="size-4" aria-hidden="true" />
      {t(`scores.${score}`)}
    </span>
  );
}
