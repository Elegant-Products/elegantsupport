import { useTranslation } from "react-i18next";
import { Skeleton } from "../components/states";

/**
 * "Elegant Support" over the workspace's name, beside the brand mark at the top
 * of the sidebar. A grey bar stands in for the name until it loads.
 */
export function WorkspaceTitle({ workspaceName }: { workspaceName: string | undefined }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="text-[13px] leading-tight font-semibold text-white">{t("appName")}</span>
      {workspaceName ? (
        <span className="truncate text-xs leading-tight text-side-muted">{workspaceName}</span>
      ) : (
        <Skeleton className="mt-1 h-2.5 w-20 opacity-30" />
      )}
    </>
  );
}
