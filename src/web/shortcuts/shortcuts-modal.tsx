import { useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Keyboard } from "lucide-react";
import { Button } from "../components/button";
import { TextInput } from "../components/fields";
import { Keys } from "../components/keys";
import { Modal } from "../components/modal";
import { EmptyState } from "../components/states";
import { createOpenState } from "../lib/open-state";
import type { Bindings } from "./bindings";
import { filterActions, groupByCategory, type ShortcutGroup } from "./groups";
import { useShortcutBindings } from "./use-shortcut-bindings";

/** Whether the shortcuts list is open. The shortcut, the user menu and the palette open it. */
export const shortcutsReference = createOpenState();

/** Every shortcut the agent has, read-only and searchable, with a way to change them. */
export function ShortcutsModal() {
  const { t } = useTranslation("shortcuts");
  const navigate = useNavigate();
  const open = shortcutsReference.useIsOpen();

  function customise() {
    shortcutsReference.close();
    navigate("/settings/shortcuts");
  }

  return (
    <Modal
      open={open}
      onClose={shortcutsReference.close}
      title={t("reference.title")}
      description={t("reference.description")}
      width="wide"
      footer={<Button onClick={customise}>{t("reference.customise")}</Button>}
    >
      {open ? <ShortcutsReference /> : null}
    </Modal>
  );
}

function ShortcutsReference() {
  const { t } = useTranslation("shortcuts");
  const [filter, setFilter] = useState("");
  const { actions, bindings } = useShortcutBindings();
  const groups = groupByCategory(filterActions(actions, bindings, filter, t));

  return (
    <div className="flex flex-col gap-4">
      <TextInput search compact value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t("filter")} aria-label={t("filter")} />
      <div className="flex max-h-[55vh] flex-col gap-5 overflow-y-auto">
        {groups.length === 0 ? (
          <EmptyState icon={<Keyboard className="size-5" />} title={t("noMatches.title", { filter: filter.trim() })} body={t("noMatches.body")} />
        ) : null}
        {groups.map((group) => (
          <ReferenceGroup key={group.categoryKey} group={group} bindings={bindings} />
        ))}
      </div>
    </div>
  );
}

function ReferenceGroup({ group, bindings }: { group: ShortcutGroup; bindings: Bindings }) {
  const { t } = useTranslation("shortcuts");
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-[13px] font-semibold text-ink">{t(group.categoryKey)}</h3>
      <ul className="divide-y divide-line">
        {group.actions.map((action) => {
          const combo = bindings[action.id];
          return (
            <li key={action.id} className="flex items-center justify-between gap-4 py-2">
              <span className="min-w-0 truncate text-[13px] text-text">{t(action.labelKey)}</span>
              {combo ? <Keys combo={combo} /> : <span className="text-xs text-muted">{t("unbound")}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
