import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { ButtonLink } from "../../components/button";
import { SkeletonRows } from "../../components/states";
import { AuthCard } from "./auth-card";

/** What the connect pages share: /connect (an app) and /connect-site (a WordPress site). */

/** The server refused the request itself (an unknown app, a bad return address, an expired page), as opposed to failing to answer. */
export function isRefused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400;
}

/** After Allow or Cancel: back to whoever asked, with a line in case the browser stays. */
export function ReturningCard({ title, message, redirectTo }: { title: string; message: string; redirectTo: string }) {
  const navigate = useNavigate();

  useEffect(() => {
    const target = new URL(redirectTo, window.location.origin);
    // It is another site, or a port on this computer. One on this site
    // (the demo's, which returns to Settings) opens in place, so the demo keeps its data.
    if (target.origin === window.location.origin) {
      navigate(`${target.pathname}${target.search}`);
      return;
    }
    window.location.assign(target.toString());
  }, [redirectTo, navigate]);

  return (
    <AuthCard title={title} description={message}>
      <SkeletonRows rows={1} />
    </AuthCard>
  );
}

/** Nothing to decide: the request can't go on. */
export function InvalidRequestCard({ title, message }: { title: string; message: string }) {
  const { t } = useTranslation("connect");
  return (
    <AuthCard title={title} description={message}>
      <ButtonLink to="/inbox/unassigned" variant="secondary" className="w-full">
        {t("backToInbox")}
      </ButtonLink>
    </AuthCard>
  );
}
