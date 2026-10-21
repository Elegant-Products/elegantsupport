import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "lucide-react";
import { useChangePreferences } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { EmptyCard, Panel } from "../../components/layout";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import type { ShortcutAction } from "../../extensions";
import { actionUsingCombo, withBinding, type Bindings } from "../../shortcuts/bindings";
import { checkCombo } from "../../shortcuts/combo";
import { formatCombo } from "../../shortcuts/format";
import { filterActions, groupByCategory } from "../../shortcuts/groups";
import { useShortcutBindings } from "../../shortcuts/use-shortcut-bindings";
import { SectionPage } from "../../components/section-layout";
import { ShortcutRow, type ShortcutConflict } from "./shortcut-row";

/** Settings → You → Keyboard shortcuts: every shortcut, and a way to change each one. */
export function KeyboardShortcutSettings() {
  const { t } = useTranslation("shortcuts");
  const { actions, overrides, bindings, preferences } = useShortcutBindings();
  const { change, saveFailed } = useChangePreferences();
  const anyCustomised = Object.keys(overrides).length > 0;

  const resetAll = anyCustomised ? (
    <Button size="small" onClick={() => change({ shortcuts: {} })}>
      {t("settings.resetAll")}
    </Button>
  ) : null;

  return (
    <SectionPage title={t("settings.title")} description={t("settings.description")} actions={resetAll}>
      {saveFailed ? <InlineMessage tone="error">{t("settings.saveFailed")}</InlineMessage> : null}
      {preferences.isPending ? (
        <Panel>
          <SkeletonRows rows={6} />
        </Panel>
      ) : null}
      {preferences.isError ? <SectionError what={t("settings.title")} onRetry={() => void preferences.refetch()} retrying={preferences.isFetching} /> : null}
      {preferences.data ? <ShortcutEditor actions={actions} overrides={overrides} bindings={bindings} onSave={(shortcuts) => change({ shortcuts })} /> : null}
    </SectionPage>
  );
}

interface ShortcutEditorProps {
  actions: ShortcutAction[];
  overrides: Bindings;
  bindings: Bindings;
  onSave: (overrides: Bindings) => void;
}

/** A row message: why a pressed combo can't be used. */
interface RowMessage {
  actionId: string;
  text: string;
}

function ShortcutEditor({ actions, overrides, bindings, onSave }: ShortcutEditorProps) {
  const { t } = useTranslation("shortcuts");
  const [filter, setFilter] = useState("");
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [message, setMessage] = useState<RowMessage | null>(null);
  const [conflict, setConflict] = useState<ShortcutConflict | null>(null);
  const groups = groupByCategory(filterActions(actions, bindings, filter, t));

  function startRecording(actionId: string) {
    setRecordingId(actionId);
    setMessage(null);
    setConflict(null);
  }

  function stopRecording() {
    setRecordingId(null);
    setMessage(null);
  }

  /** Gives an action a combo, unless it can't be bound or another action has it (then the agent decides). */
  function requestCombo(actionId: string, combo: string) {
    const check = checkCombo(combo);
    if (check === "needsModifier") {
      setMessage({ actionId, text: t("errors.needsModifier") });
      return;
    }
    if (check === "reserved") {
      setMessage({ actionId, text: t("errors.reserved", { keys: formatCombo(combo) }) });
      return;
    }
    if (check === "invalid") {
      return;
    }
    stopRecording();
    if (bindings[actionId] === combo) {
      return;
    }
    const otherId = actionUsingCombo(bindings, combo, actionId);
    if (otherId !== null) {
      setConflict({ actionId, combo, otherId });
      return;
    }
    onSave(withBinding(actions, overrides, actionId, combo));
  }

  /** The action takes the combo; the other action takes the action's previous combo, so no two share one. */
  function swap() {
    if (!conflict) {
      return;
    }
    const previous = bindings[conflict.actionId];
    let next = withBinding(actions, overrides, conflict.actionId, conflict.combo);
    if (previous) {
      next = withBinding(actions, next, conflict.otherId, previous);
    }
    setConflict(null);
    onSave(next);
  }

  function reset(action: ShortcutAction) {
    setConflict(null);
    requestCombo(action.id, action.defaultCombo);
  }

  return (
    <div className="flex flex-col gap-6">
      <TextInput search compact value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t("filter")} aria-label={t("filter")} />
      {groups.length === 0 ? (
        <EmptyCard icon={<Keyboard className="size-5" />} title={t("noMatches.title", { filter: filter.trim() })} body={t("noMatches.body")} />
      ) : null}
      {groups.map((group) => (
        <Panel key={group.categoryKey} title={t(group.categoryKey)}>
          <ul className="-my-3 divide-y divide-line">
            {group.actions.map((action) => (
              <ShortcutRow
                key={action.id}
                action={action}
                combo={bindings[action.id]}
                customised={overrides[action.id] !== undefined}
                recording={recordingId === action.id}
                message={message?.actionId === action.id ? message.text : null}
                conflict={conflict?.actionId === action.id ? conflict : null}
                onStart={() => startRecording(action.id)}
                onCancel={stopRecording}
                onCombo={(combo) => requestCombo(action.id, combo)}
                onReset={() => reset(action)}
                onSwap={swap}
                onDismissConflict={() => setConflict(null)}
              />
            ))}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
