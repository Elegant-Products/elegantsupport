import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { PenLine } from "lucide-react";
import type { Id, TicketPresence } from "../../../shared/types";
import { presenceOn, replyingOn, usePresence } from "../../api/presence";
import { useAgents } from "../../api/queries";
import { Callout } from "../../components/callout";
import { TeammatePresence } from "../../components/presence";
import { avatarForPerson, type AvatarPerson } from "../../lib/agent-avatar";
import { firstName } from "../../lib/format";

/**
 * Collision detection: who else is on a ticket, so two agents don't answer the
 * same customer. The header says who is viewing or replying, the composer
 * warns when you start writing while someone else is, and the ticket list
 * marks tickets being replied to.
 */

/** "Mei", "Mei and Daniel", "Mei, Daniel and Leo". */
function joinFirstNames(entries: TicketPresence[], language: string): string {
  const names: string[] = [];
  for (const entry of entries) {
    names.push(firstName(entry.agentName));
  }
  return new Intl.ListFormat(language, { type: "conjunction" }).format(names);
}

/** What the header says: who is replying when anyone is, otherwise who is viewing. */
function presenceSentence(entries: TicketPresence[], replying: TicketPresence[], t: TFunction, language: string): string {
  if (replying.length > 0) {
    return t("presence.replying", { count: replying.length, names: joinFirstNames(replying, language) });
  }
  return t("presence.viewing", { count: entries.length, names: joinFirstNames(entries, language) });
}

/** In the ticket header: the teammates on this ticket and what they're doing. Nothing when it's only you. */
export function TicketPresenceBadge({ ticketId }: { ticketId: Id }) {
  const { t, i18n } = useTranslation("inbox");
  const presence = usePresence();
  const agents = useAgents();
  const entries = presenceOn(presence, ticketId);
  if (entries.length === 0) {
    return null;
  }
  const replying = replyingOn(presence, ticketId);
  const people: AvatarPerson[] = [];
  for (const entry of entries) {
    people.push(avatarForPerson(agents.data, entry.agentId, entry.agentName));
  }
  return <TeammatePresence people={people} label={presenceSentence(entries, replying, t, i18n.language)} writing={replying.length > 0} />;
}

/** Above the composer, once you've started writing while a teammate is already replying. */
export function CollisionWarning({ ticketId, writing }: { ticketId: Id; writing: boolean }) {
  const { t, i18n } = useTranslation("inbox");
  const presence = usePresence();
  const replying = replyingOn(presence, ticketId);
  if (!writing || replying.length === 0) {
    return null;
  }
  return (
    <Callout tone="info" title={t("presence.warningTitle", { count: replying.length, names: joinFirstNames(replying, i18n.language) })}>
      {t("presence.warningBody")}
    </Callout>
  );
}

/** In the ticket list row: a small pen while a teammate is replying, named for screen readers and on hover. */
export function ReplyingIndicator({ ticketId }: { ticketId: Id }) {
  const { t, i18n } = useTranslation("inbox");
  const presence = usePresence();
  const replying = replyingOn(presence, ticketId);
  if (replying.length === 0) {
    return null;
  }
  const label = t("presence.replying", { count: replying.length, names: joinFirstNames(replying, i18n.language) });
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 text-brand-ink">
      <PenLine className="size-3.5" aria-hidden="true" />
    </span>
  );
}
