import { useTranslation } from "react-i18next";
import type { AgentAvailability } from "../../shared/types";
import { useCurrentAgent, useSetAvailability } from "../api/queries";
import { Menu, MenuItem } from "../components/menu";
import { AvailabilityPill, PresenceDot } from "../components/presence";
import { Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { ShortcutHint } from "../shortcuts/shortcut-hint";

/** The signed-in agent's availability for live chats, and ways to change it. */
export function useAvailability() {
  const { t } = useTranslation();
  const agent = useCurrentAgent();
  const setAvailability = useSetAvailability();
  const { showToast } = useToast();
  const availability = agent.data?.availability;

  /** `announce` confirms the change in a toast, for the shortcut, which has no other feedback. */
  function change(next: AgentAvailability, announce = false) {
    setAvailability.mutate(next, {
      onSuccess: () => {
        if (announce) {
          showToast(t(`availability.changed.${next}`));
        }
      },
      onError: () => showToast(t("availability.changeFailed"), "info"),
    });
  }

  /** Online to away and back. */
  function toggle() {
    if (!availability) {
      return;
    }
    let next: AgentAvailability = "online";
    if (availability === "online") {
      next = "away";
    }
    change(next, true);
  }

  return { availability, change, toggle };
}

interface AvailabilityControlProps {
  availability: AgentAvailability | undefined;
  onChange: (availability: AgentAvailability) => void;
}

/** The status pill in the top bar. */
export function AvailabilityMenu({ availability, onChange }: AvailabilityControlProps) {
  if (!availability) {
    return <Skeleton className="h-control-sm w-24 rounded-full" />;
  }
  return (
    <Menu
      align="end"
      width={180}
      trigger={(props) => (
        <AvailabilityPill {...props} availability={availability}>
          <ShortcutHint actionId="global.toggleAvailability" />
        </AvailabilityPill>
      )}
    >
      <AvailabilityChoices availability={availability} onChange={onChange} />
    </Menu>
  );
}

/** Online and Away as menu items, for the status pill and the account menu. */
export function AvailabilityChoices({ availability, onChange }: AvailabilityControlProps) {
  const { t } = useTranslation();
  return (
    <>
      <MenuItem icon={<PresenceDot online />} selected={availability === "online"} onSelect={() => onChange("online")}>
        {t("availability.online")}
      </MenuItem>
      <MenuItem icon={<PresenceDot online={false} />} selected={availability === "away"} onSelect={() => onChange("away")}>
        {t("availability.away")}
      </MenuItem>
    </>
  );
}
