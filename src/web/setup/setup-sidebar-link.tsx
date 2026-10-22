import { NavLink } from "react-router";
import { useTranslation } from "react-i18next";
import { useSetupChecklist } from "../api/queries";
import { ProgressRing } from "../components/progress-ring";
import { itemTitleClasses, navItemClasses } from "../shell/sidebar-classes";
import { useSetupProgress } from "./use-setup-progress";

/**
 * The small progress ring at the top of the sidebar, linking to the setup
 * checklist. It shows until the agent hides the checklist. While it loads or
 * can't load it stays out of the way; the checklist itself shows those states.
 */
export function SetupSidebarLink() {
  const { t } = useTranslation("setup");
  const checklist = useSetupChecklist();
  const progress = useSetupProgress();

  if (!checklist.data || checklist.data.dismissed || progress.status !== "ready") {
    return null;
  }

  const counts = { done: progress.doneCount, total: progress.total };

  return (
    <NavLink to="/setup" className={({ isActive }) => navItemClasses(isActive)}>
      <ProgressRing done={progress.doneCount} total={progress.total} size={18} onSidebar />
      <span className={itemTitleClasses}>
        {t("sidebar.title")}
        <span className="sr-only"> ({t("sidebar.progress", counts)})</span>
      </span>
      <span aria-hidden="true" className="text-[11px] text-side-muted tabular-nums rail:hidden">
        {progress.doneCount}/{progress.total}
      </span>
    </NavLink>
  );
}
