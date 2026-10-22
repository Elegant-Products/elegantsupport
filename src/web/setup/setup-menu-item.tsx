import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ListChecks } from "lucide-react";
import { useSetupChecklist } from "../api/queries";
import { MenuItem } from "../components/menu";
import { useReopenSetupChecklist } from "./use-checklist-visibility";

/** In the account menu once the agent has hidden the setup checklist: brings it back and opens it. */
export function SetupChecklistMenuItem() {
  const { t } = useTranslation("setup");
  const navigate = useNavigate();
  const checklist = useSetupChecklist();
  const reopen = useReopenSetupChecklist();

  if (!checklist.data || !checklist.data.dismissed) {
    return null;
  }

  function open() {
    reopen();
    navigate("/setup");
  }

  return (
    <MenuItem icon={<ListChecks className="size-4" />} onSelect={open}>
      {t("menu.reopen")}
    </MenuItem>
  );
}
