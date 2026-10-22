import type { PresenceActivity, TicketPresence } from "../../../shared/types";
import * as data from "./fixtures";
import { respond } from "./simulate";

/**
 * The mock's presence feed: who else is on which ticket. The mock has no
 * other dashboards, so what the signed-in agent reports goes nowhere; instead
 * Mei visits one seeded ticket over and over, the way a teammate would:
 * - about 6 seconds after the page loads she opens Noah's 3D Secure ticket (#1036),
 * - starts replying 8 seconds later and writes for about half a minute,
 * - reads on for a while, then leaves; a minute later she comes back.
 */

type Listener = (presence: TicketPresence[]) => void;

const listeners = new Set<Listener>();
let presence: TicketPresence[] = [];

function publish(): void {
  for (const listener of listeners) {
    listener(structuredClone(presence));
  }
}

export function subscribeTicketPresence(listener: Listener): () => void {
  listeners.add(listener);
  listener(structuredClone(presence));
  scheduleVisits();
  return () => {
    listeners.delete(listener);
  };
}

/** Accepted and dropped: no other dashboard is listening in the demo. */
export function reportTicketPresence(): Promise<void> {
  return respond("reportTicketPresence", () => undefined);
}

// ---------- Mei's visits ----------

const VISITED_TICKET_ID = "tk_1036";
const VISITOR_ID = "ag_mei";

const FIRST_VISIT_MS = 6_000;
const STARTS_REPLYING_MS = 8_000;
const STOPS_REPLYING_MS = 30_000;
const LEAVES_MS = 15_000;
const COMES_BACK_MS = 60_000;

let visitsScheduled = false;

function visitorName(): string {
  const visitor = data.agents.find((agent) => agent.id === VISITOR_ID);
  return visitor?.name ?? "";
}

function setVisitor(activity: PresenceActivity | null): void {
  presence = [];
  if (activity) {
    presence = [{ ticketId: VISITED_TICKET_ID, agentId: VISITOR_ID, agentName: visitorName(), activity }];
  }
  publish();
}

function scheduleVisits(): void {
  if (visitsScheduled) {
    return;
  }
  visitsScheduled = true;
  setTimeout(visit, FIRST_VISIT_MS);
}

/** One visit: viewing, replying, viewing again, gone; then the next visit. */
function visit(): void {
  setVisitor("viewing");
  let elapsed = STARTS_REPLYING_MS;
  setTimeout(() => setVisitor("replying"), elapsed);
  elapsed += STOPS_REPLYING_MS;
  setTimeout(() => setVisitor("viewing"), elapsed);
  elapsed += LEAVES_MS;
  setTimeout(() => setVisitor(null), elapsed);
  elapsed += COMES_BACK_MS;
  setTimeout(visit, elapsed);
}
