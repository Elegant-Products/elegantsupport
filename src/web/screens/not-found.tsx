import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Compass } from "lucide-react";
import { EmptyState } from "../components/states";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<Compass className="size-5" />}
      title={t("notFound.title")}
      body={t("notFound.body")}
      action={
        <Link to="/inbox" className="font-medium text-brand-ink hover:underline">
          {t("notFound.action")}
        </Link>
      }
      className="mt-16"
    />
  );
}
