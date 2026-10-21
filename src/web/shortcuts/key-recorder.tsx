import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keys } from "../components/keys";
import { cx } from "../lib/cx";
import { comboFromEvent, isModifierCode, modifiersFromEvent, type Modifiers } from "./combo";
import { modifierLabels } from "./format";
import { setRecordingShortcut } from "./guards";

interface KeyRecorderProps {
  combo: string | undefined;
  /** The agent changed this one from its default: it gets the tinted look. */
  customised: boolean;
  recording: boolean;
  /** The action's name, for screen readers. */
  actionLabel: string;
  onStart: () => void;
  onCancel: () => void;
  /** A full combo was pressed. The screen decides whether to accept it. */
  onCombo: (combo: string) => void;
}

const NO_MODIFIERS: Modifiers = { mod: false, alt: false, shift: false };

/**
 * The key button in Settings → Keyboard shortcuts. Click it and press the new
 * combo; the modifiers held so far show as you press them. Escape or a click
 * anywhere else cancels. While it listens, no shortcut fires.
 */
export function KeyRecorder({ combo, customised, recording, actionLabel, onStart, onCancel, onCombo }: KeyRecorderProps) {
  const { t } = useTranslation("shortcuts");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [held, setHeld] = useState(NO_MODIFIERS);
  const callbacks = useRef({ onCancel, onCombo });

  useEffect(() => {
    callbacks.current = { onCancel, onCombo };
  });

  useEffect(() => {
    if (!recording) {
      return;
    }
    setRecordingShortcut(true);
    setHeld(NO_MODIFIERS);

    function onKeyDown(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();
      const modifiers = modifiersFromEvent(event);
      if (isModifierCode(event.code)) {
        setHeld(modifiers);
        return;
      }
      const pressedEscapeAlone = event.code === "Escape" && !modifiers.mod && !modifiers.alt && !modifiers.shift;
      if (pressedEscapeAlone) {
        callbacks.current.onCancel();
        return;
      }
      const pressed = comboFromEvent(event);
      if (pressed !== null) {
        callbacks.current.onCombo(pressed);
      }
    }

    function onKeyUp(event: KeyboardEvent) {
      setHeld(modifiersFromEvent(event));
    }

    function onPointerDown(event: PointerEvent) {
      if (buttonRef.current && !buttonRef.current.contains(event.target as Node)) {
        callbacks.current.onCancel();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      setRecordingShortcut(false);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [recording]);

  function toggle() {
    if (recording) {
      onCancel();
      return;
    }
    onStart();
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={toggle}
      aria-pressed={recording}
      aria-label={recording ? t("recorder.listening", { name: actionLabel }) : t("recorder.change", { name: actionLabel })}
      className={cx(
        "inline-flex h-control-sm min-w-[104px] shrink-0 items-center justify-center gap-1.5 rounded-control border px-2.5 text-[13px] transition-colors",
        recordingLook(recording, customised),
      )}
    >
      <RecorderLabel combo={combo} recording={recording} held={held} />
    </button>
  );
}

function recordingLook(recording: boolean, customised: boolean): string {
  if (recording) {
    return "border-brand-500 bg-surface text-ink shadow-focus";
  }
  if (customised) {
    return "border-brand-100 bg-brand-50 text-brand-ink hover:bg-brand-100";
  }
  return "border-line-strong bg-surface text-text hover:bg-sunken";
}

function RecorderLabel({ combo, recording, held }: { combo: string | undefined; recording: boolean; held: Modifiers }) {
  const { t } = useTranslation("shortcuts");

  if (recording) {
    const preview = modifierLabels(held);
    return (
      <>
        {preview.length > 0 ? <span className="font-medium text-ink">{preview.join(" ")}</span> : null}
        <span className="text-muted">{t("recorder.pressKeys")}</span>
      </>
    );
  }
  if (!combo) {
    return <span className="text-muted">{t("unbound")}</span>;
  }
  return <Keys combo={combo} />;
}
