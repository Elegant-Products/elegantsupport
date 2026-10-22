import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import type { AgentAvailability } from "../../shared/types";
import type { AvatarPerson } from "../lib/agent-avatar";
import { cx } from "../lib/cx";
import { Avatar } from "./badges";

/**
 * Who is around right now: an agent's availability and a chat customer's
 * presence.
 */

/**
 * Green when online, grey when not. `outlined` adds a ring in the surface
 * colour, for a dot that sits on the corner of an avatar.
 */
export function PresenceDot({ online, outlined = false, label }: { online: boolean; outlined?: boolean; label?: string }) {
  const colour = online ? "bg-success" : "bg-faint";
  const shape = outlined ? "size-2.5 border-2 border-surface" : "size-2";
  if (label) {
    return <span role="img" aria-label={label} className={cx("inline-block shrink-0 rounded-full", colour, shape)} />;
  }
  return <span aria-hidden="true" className={cx("inline-block shrink-0 rounded-full", colour, shape)} />;
}

interface PresenceAvatarProps {
  name: string;
  /** Spread from agentAvatar for an agent; a customer has none. */
  photoUrl?: string | null;
  /** The dot on the bottom corner; its label says the status to screen readers. Null shows no dot. */
  presence: { online: boolean; label: string } | null;
  /** When given, a brand dot on the top corner marks the person's ticket unread, with this screen-reader label. */
  unreadLabel?: string;
}

/** An avatar with a presence dot on its corner, and an unread dot when there's something new from them. */
export function PresenceAvatar({ name, photoUrl = null, presence, unreadLabel }: PresenceAvatarProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={name} photoUrl={photoUrl} size={32} />
      {unreadLabel ? (
        <span role="img" aria-label={unreadLabel} className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-brand-500" />
      ) : null}
      {presence ? (
        <span className="absolute -right-0.5 -bottom-0.5 flex">
          <PresenceDot online={presence.online} outlined label={presence.label} />
        </span>
      ) : null}
    </span>
  );
}

/** The three pulsing dots of someone writing. */
function TypingDots() {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      <span className="es-typing-dot size-1.5 rounded-full bg-muted" />
      <span className="es-typing-dot size-1.5 rounded-full bg-muted" />
      <span className="es-typing-dot size-1.5 rounded-full bg-muted" />
    </span>
  );
}

/** "Priya is typing…" after three pulsing dots. Pass the whole sentence as the label. */
export function TypingIndicator({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-xs text-muted">
      <TypingDots />
      {label}
    </p>
  );
}

interface TeammatePresenceProps {
  /** The teammates, each shown as an avatar (see agentAvatar); they overlap a little. */
  people: AvatarPerson[];
  /** The whole sentence, like "Mei is viewing" or "Mei is replying…". */
  label: string;
  /** Someone is writing: the typing dots show before the sentence. */
  writing: boolean;
}

/** Teammates on the same ticket as you: their avatars, then what they're doing. */
export function TeammatePresence({ people, label, writing }: TeammatePresenceProps) {
  return (
    <p role="status" className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted">
      <span className="flex shrink-0 -space-x-1.5">
        {people.map((person) => (
          <span key={person.name} className="flex rounded-full ring-2 ring-surface">
            <Avatar {...person} size={20} />
          </span>
        ))}
      </span>
      {writing ? <TypingDots /> : null}
      <span className="truncate">{label}</span>
    </p>
  );
}

interface AvailabilityPillProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> {
  availability: AgentAvailability;
  /** Extras that sit on the pill, like a ShortcutHint. */
  children?: ReactNode;
}

/** The signed-in agent's status, as a menu trigger: "● Online ⌄". Spread the Menu's trigger props onto it. */
export function AvailabilityPill({ availability, children, ...rest }: AvailabilityPillProps) {
  const { t } = useTranslation();
  const label = t(`availability.${availability}`);
  return (
    <button
      type="button"
      aria-label={t("availability.current", { status: label })}
      className="relative inline-flex h-control-sm items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[13px] font-medium text-text hover:bg-sunken"
      {...rest}
    >
      <PresenceDot online={availability === "online"} />
      <span className="max-sm:hidden">{label}</span>
      <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      {children}
    </button>
  );
}
