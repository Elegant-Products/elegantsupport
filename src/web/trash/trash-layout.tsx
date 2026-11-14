import { Navigate, Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { useTrashLists } from "../api/queries";
import { SectionLayout } from "../components/section-layout";
import type { SectionLink } from "../components/section-context";
import { useAllowedTrashKinds } from "../lib/permissions";
import { SectionIndex } from "../components/section-list";

/** Trash: a tab for each kind of record the agent's role can manage, with how many are in Trash, and the chosen kind on the right. */
export function TrashLayout() {
  const { t } = useTranslation("trash");
  const kinds = useAllowedTrashKinds();
  const lists = useTrashLists(kinds.map((display) => display.kind));

  const links: SectionLink[] = [];
  for (let index = 0; index < kinds.length; index += 1) {
    const display = kinds[index];
    links.push({ to: `/trash/${display.path}`, label: t(display.labelKey), icon: display.icon, count: lists[index]?.data?.length });
  }

  return (
    <SectionLayout title={t("common:nav.trash")} groups={[{ label: t("tabsLabel"), links }]}>
      <Outlet />
    </SectionLayout>
  );
}

/** /trash: the first tab the agent can open. A role that can manage no kind of record goes back to the inbox. */
export function TrashIndex() {
  const kinds = useAllowedTrashKinds();
  const first = kinds[0];
  if (!first) {
    return <Navigate to="/inbox" replace />;
  }
  return <SectionIndex firstSection={`/trash/${first.path}`} />;
}
