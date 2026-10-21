import { useTranslation } from "react-i18next";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { InlineMessage } from "../../components/states";
import { getShortcutActions, type ShortcutAction } from "../../extensions";
import { formatCombo } from "../../shortcuts/format";
import { KeyRecorder } from "../../shortcuts/key-recorder";

/** The agent pressed a combo another action already has. */
export interface ShortcutConflict {
  actionId: string;
  combo: string;
  otherId: string;
}

interface ShortcutRowProps {
  action: ShortcutAction;
  combo: string | undefined;
  customised: boolean;
  recording: boolean;
  message: string | null;
  conflict: ShortcutConflict | null;
  onStart: () => void;
  onCancel: () => void;
  onCombo: (combo: string) => void;
  onReset: () => void;
  onSwap: () => void;
  /** Closes the conflict banner without changing anything. */
  onDismissConflict: () => void;
}

/** One shortcut: what it does on the left, its key button (and Reset when changed) on the right. */
export function ShortcutRow({
  action,
  combo,
  customised,
  recording,
  message,
  conflict,
  onStart,
  onCancel,
  onCombo,
  onReset,
  onSwap,
  onDismissConflict,
}: ShortcutRowProps) {
  const { t } = useTranslation("shortcuts");
  const label = t(action.labelKey);

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <p className="text-[13px] font-medium text-ink">{label}</p>
          <p className="text-[13px] text-muted">{t(action.descriptionKey)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {customised ? (
            <Button size="small" variant="ghost" onClick={onReset} aria-label={t("settings.resetOne", { name: label })}>
              {t("settings.reset")}
            </Button>
          ) : null}
          <KeyRecorder
            combo={combo}
            customised={customised}
            recording={recording}
            actionLabel={label}
            onStart={onStart}
            onCancel={onCancel}
            onCombo={onCombo}
          />
        </div>
      </div>
      {message ? <InlineMessage tone="error">{message}</InlineMessage> : null}
      {conflict ? <ConflictBanner conflict={conflict} onSwap={onSwap} onCancel={onDismissConflict} /> : null}
    </li>
  );
}

function ConflictBanner({ conflict, onSwap, onCancel }: { conflict: ShortcutConflict; onSwap: () => void; onCancel: () => void }) {
  const { t } = useTranslation("shortcuts");
  const other = getShortcutActions().find((item) => item.id === conflict.otherId);
  const otherName = other ? t(other.labelKey) : conflict.otherId;

  return (
    <Callout tone="info">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{t("conflict.text", { keys: formatCombo(conflict.combo), name: otherName })}</p>
        <div className="flex items-center gap-2">
          <Button size="small" onClick={onCancel}>
            {t("common:actions.cancel")}
          </Button>
          <Button size="small" variant="primary" onClick={onSwap}>
            {t("conflict.swap")}
          </Button>
        </div>
      </div>
    </Callout>
  );
}
