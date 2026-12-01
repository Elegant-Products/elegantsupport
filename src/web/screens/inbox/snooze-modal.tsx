import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "../../../shared/types";
import { Button } from "../../components/button";
import { ChoiceGroup } from "../../components/choice-group";
import { TextInput } from "../../components/fields";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { formatDateTime } from "../../lib/format";
import { snoozePresets, toDateTimeLocal, type SnoozePreset } from "../../lib/snooze-times";
import { errorMessage, focusField } from "../../lib/validation";
import { useTicketChanges } from "./use-ticket-changes";

type SnoozeChoice = SnoozePreset | "custom";

const CUSTOM_FIELD_ID = "snooze-custom-time";

interface SnoozeModalProps {
  ticket: Ticket;
  open: boolean;
  onClose: () => void;
  /** Runs once the snooze is saved, after the modal closes. */
  onSnoozed: () => void;
}

/** "Snooze until…": later today, tomorrow morning, next week, or a date and time of the agent's own. */
export function SnoozeModal({ ticket, open, onClose, onSnoozed }: SnoozeModalProps) {
  const { t } = useTranslation("inbox");
  const changes = useTicketChanges(ticket.id);
  const [now] = useState(() => new Date());
  const presets = snoozePresets(now);
  const [choice, setChoice] = useState<SnoozeChoice>(presets[0].preset);
  const [customTime, setCustomTime] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);

  const options: Array<{ value: SnoozeChoice; label: string; description?: string }> = [];
  for (const { preset, until } of presets) {
    options.push({ value: preset, label: t(`snooze.presets.${preset}`), description: formatDateTime(until.toISOString()) });
  }
  options.push({ value: "custom", label: t("snooze.presets.custom") });

  /** The chosen time as ISO. Null when the custom time is missing or already past, and then the field says which. */
  function checkedTime(): string | null {
    const preset = presets.find((entry) => entry.preset === choice);
    if (preset) {
      return preset.until.toISOString();
    }
    if (customTime === "") {
      setCustomError(t("snooze.customRequired"));
      return null;
    }
    const custom = new Date(customTime);
    if (custom.getTime() <= Date.now()) {
      setCustomError(t("snooze.customPast"));
      return null;
    }
    return custom.toISOString();
  }

  function submit() {
    const until = checkedTime();
    if (!until) {
      focusField(CUSTOM_FIELD_ID);
      return;
    }
    changes.snooze(until, () => {
      onClose();
      onSnoozed();
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("snooze.title")}
      description={t("snooze.description")}
      footer={
        <>
          {changes.error ? (
            <span className="mr-auto self-center">
              <InlineMessage tone="error">{errorMessage(changes.error, t("ticket.updateFailed"))}</InlineMessage>
            </span>
          ) : null}
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={changes.saving}>
            {t("snooze.submit")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ChoiceGroup label={t("snooze.when")} value={choice} options={options} onChange={setChoice} />
        {choice === "custom" ? (
          <TextInput
            id={CUSTOM_FIELD_ID}
            type="datetime-local"
            label={t("snooze.customLabel")}
            required
            min={toDateTimeLocal(now)}
            value={customTime}
            error={customError}
            onChange={(event) => {
              setCustomTime(event.target.value);
              setCustomError(null);
            }}
          />
        ) : null}
      </div>
    </Modal>
  );
}
