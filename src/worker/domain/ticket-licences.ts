import { licenceName } from "../../shared/stores";
import { writeLicenceEvent, type LicenceEventDetail } from "../../shared/licence-events";
import type { ConversationEvent, StoreLicenceKey, StoreLicenceSite, StoreProblem, TicketLicenceRef, TicketSummary } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import type { SignedInMember } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
import { notFound, RequestError } from "../lib/errors";
import { StoreError, type StoreConnector, type StoreLicenceRecord } from "../stores/connector";
import { getCustomer } from "./customers";
import { connectedStores } from "./stores";
import { addEvent } from "./thread";
import { getTicketSummary } from "./ticket-records";
import { checkNotMerged, checkNotTrashed } from "./tickets";

/**
 * A licence of a ticket's customer, one at a time: the sites it is active on, and its key.
 * The store is asked each time and nothing is cached. The licence must belong to the
 * ticket's customer in the store, so an id from anywhere else is a 404. Copying a key is
 * recorded on the ticket.
 */

/** The request needed the store, and the store failed. Not a 5xx: the dashboard hides those messages, and an agent can act on these. */
const STORE_FAILED = 424;

const PROBLEM_MESSAGES: Record<StoreProblem, string> = {
  unreachable: "The store didn't answer. Try again in a moment.",
  wrongPassword: "The store refused the connection. Someone who manages settings can fix it in Settings → FluentCart.",
  missingPermission: "The WordPress user connected to Elegant Support isn't allowed to do this in the store.",
  notInstalled: "FluentCart Pro wasn't found in the store.",
  unexpectedAnswer: "The store answered with an error. Try again in a moment.",
};

function toRequestError(error: unknown): unknown {
  if (error instanceof StoreError) {
    return new RequestError(STORE_FAILED, PROBLEM_MESSAGES[error.problem]);
  }
  return error;
}

interface TicketLicence {
  ticket: TicketSummary;
  store: StoreConnector;
  record: StoreLicenceRecord;
}

/** The licence as the store has it now. A ticket, store or licence that isn't there, or isn't this customer's, is a 404. */
async function readTicketLicence(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef): Promise<TicketLicence> {
  const ticket = await getTicketSummary(db, member.workspace.id, ref.ticketId);
  const customer = await getCustomer(db, member, ticket.customerId);
  const stores = await connectedStores(db, env.SETTINGS_ENCRYPTION_KEY, member.workspace.id);
  const store = stores.find((candidate) => candidate.id === ref.connector);
  if (!store) {
    throw notFound("store");
  }
  let record: StoreLicenceRecord | null;
  try {
    record = await store.readLicence(customer.email, ref.licenceId);
  } catch (error) {
    throw toRequestError(error);
  }
  if (record === null) {
    throw notFound("licence");
  }
  return { ticket, store, record };
}

/** What happens to a licence is written on the ticket, so the ticket must still be one people work on. */
function checkTicketCanRecord(ticket: TicketSummary): void {
  checkNotMerged(ticket);
  checkNotTrashed(ticket);
}

async function recordOnTicket(
  env: Env,
  db: Db,
  member: SignedInMember,
  ref: TicketLicenceRef,
  event: ConversationEvent,
  detail: LicenceEventDetail,
  now: Date,
): Promise<void> {
  const workspaceId = member.workspace.id;
  const author = { authorId: member.agent.id, authorName: member.agent.name };
  await runTogether(db, addEvent(db, workspaceId, { ticketId: ref.ticketId, event, ...author, detail: writeLicenceEvent(detail) }, now));
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ref.ticketId });
}

export async function listLicenceSites(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef): Promise<StoreLicenceSite[]> {
  const { record } = await readTicketLicence(env, db, member, ref);
  return record.sites;
}

/** The whole key, once the copy is on the ticket. */
export async function copyLicenceKey(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef, now: Date): Promise<StoreLicenceKey> {
  const { ticket, record } = await readTicketLicence(env, db, member, ref);
  checkTicketCanRecord(ticket);
  const detail = { licence: licenceName(record.licence), keyEnding: record.licence.keyEnding };
  await recordOnTicket(env, db, member, ref, "licenceKeyCopied", detail, now);
  return { key: record.key };
}
