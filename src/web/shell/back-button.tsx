import { useTranslation } from "react-i18next";
import { ChevronLeft } from "lucide-react";
import { Button } from "../components/button";
import { useAppBack } from "./app-history";

/** "‹ Back" at the left of the top bar: the app's only back control. Disabled when there is no earlier page in this tab. */
export function BackButton() {
  const { t } = useTranslation();
  const { canGoBack, goBack } = useAppBack();

  return (
    <Button variant="ghost" size="small" icon={<ChevronLeft className="size-4" aria-hidden="true" />} disabled={!canGoBack} onClick={goBack}>
      <span className="max-sm:sr-only">{t("actions.back")}</span>
    </Button>
  );
}
