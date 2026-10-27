import { useEffect } from "react";
import { useRouteError } from "react-router";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { Button, ButtonLink } from "../components/button";
import { EmptyState } from "../components/states";

/** What a screen shows when it crashes: what happened, and two ways forward. */
function RouteErrorPanel() {
  const { t } = useTranslation();
  const error = useRouteError();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <EmptyState
      icon={<AlertTriangle className="size-5" aria-hidden="true" />}
      title={t("routeError.title")}
      body={t("routeError.body")}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            {t("routeError.reload")}
          </Button>
          <ButtonLink to="/inbox">{t("routeError.toInbox")}</ButtonLink>
        </div>
      }
    />
  );
}

/** For one page inside the app: the sidebar and top bar stay, so the rest of the app is still usable. */
export function SectionRouteError() {
  return (
    <div role="alert" className="mt-16">
      <RouteErrorPanel />
    </div>
  );
}

/** For anything outside the app frame (sign-in, the shell itself): the whole window. */
export function RootRouteError() {
  return (
    <div role="alert" className="flex min-h-full items-center justify-center bg-paper">
      <RouteErrorPanel />
    </div>
  );
}
