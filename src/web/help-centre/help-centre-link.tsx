import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { helpCentreHref } from "../api";
import { Button, ButtonLink } from "../components/button";
import { InlineMessage } from "../components/states";
import { useHelpCentreSettings } from "./queries";

interface HelpCentreLinkProps {
  /** A path from helpCentrePaths, e.g. helpCentrePaths.home. */
  path: string;
  label: string;
  size?: "default" | "small";
}

/**
 * Opens a page of the public help centre in a new tab, from the dashboard.
 * The address comes with the help centre's settings, so the button waits
 * for them and says so when they can't load.
 */
export function HelpCentreLink({ path, label, size = "default" }: HelpCentreLinkProps) {
  const { t } = useTranslation("helpCentre");
  const settings = useHelpCentreSettings();
  const icon = <ExternalLink className="size-4" aria-hidden="true" />;

  if (!settings.data) {
    return (
      <>
        {settings.isError ? <InlineMessage tone="error">{t("agent.linkFailed")}</InlineMessage> : null}
        <Button icon={icon} size={size} loading={settings.isPending} disabled>
          {label}
        </Button>
      </>
    );
  }
  return (
    <ButtonLink href={helpCentreHref(settings.data, path)} size={size} icon={icon}>
      {label}
    </ButtonLink>
  );
}
