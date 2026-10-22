import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { useTrashLists } from "../api/queries";
import { SectionLayout } from "../components/section-layout";
import type { SectionLink } from "../components/section-context";
import { getTrashKinds } from "../extensions";

/** Trash: a tab for each kind of record, with how many are in Trash, and the chosen kind on the right. */
export function TrashLayout() {
  const { t } = useTranslation("trash");
  const kinds = getTrashKinds();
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
