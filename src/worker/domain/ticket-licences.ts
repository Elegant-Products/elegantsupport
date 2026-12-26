import { extensionStart, isAllowedExtension } from "../../shared/licence-extension";
import { licenceName } from "../../shared/stores";
import { writeLicenceEvent, type LicenceEventDetail } from "../../shared/licence-events";
import type { ConversationEvent, StoreLicenceKey, StoreLicenceSite, StoreProblem, TicketLicenceRef, TicketSummary } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import type { SignedInMember } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
import { notFound, RequestError } from "../lib/errors";
import { StoreError, type StoreConnector, type StoreLicenceActions, type StoreLicenceRecord } from "../stores/connector";
import { getCustomer } from "./customers";
import { connectedStores } from "./stores";
import { addEvent } from "./thread";
import { getTicketSummary } from "./ticket-records";
import { checkNotMerged, checkNotTrashed } from "./tickets";

/**
 * A licence of a ticket's customer, one at a time: the sites it is active on, its key, and,
 * when the workspace turned it on, changing it: removing a site, extending it, a new key.
 * The store is asked each time and nothing is cached. The licence must belong to the
 * ticket's customer in the store, so an id from anywhere else is a 404. Copying a key and
 * every change are recorded on the ticket.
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

// ---------- Changing it ----------

const CHANGE_PROBLEM_MESSAGES: Record<StoreProblem, string> = {
  ...PROBLEM_MESSAGES,
  unreachable: "The store didn't answer, so the change may have gone through. Check the licence before you try again.",
  unexpectedAnswer: "The store answered with an error. Check the licence before you try again.",
  missingPermission: "The connected WordPress user can't manage licences in FluentCart. Connect one who can in Settings → FluentCart.",
};

/** What a change does in the store, and what the ticket says about it. */
interface LicenceChange {
  run: (actions: StoreLicenceActions) => Promise<void>;
  event: ConversationEvent;
  detail: Omit<LicenceEventDetail, "licence" | "keyEnding">;
}

/**
 * Changes the licence once and records it. It is never tried again by itself: a store that
 * didn't answer may have done it. The dashboard then asks the store for the purchases again.
 */
async function changeLicence(
  env: Env,
  db: Db,
  member: SignedInMember,
  ref: TicketLicenceRef,
  now: Date,
  planChange: (record: StoreLicenceRecord) => LicenceChange,
): Promise<void> {
  const { ticket, store, record } = await readTicketLicence(env, db, member, ref);
  checkTicketCanRecord(ticket);
  if (store.licenceActions === null) {
    throw new RequestError(403, "Changing licences is turned off. Someone who manages settings can turn it on in Settings → FluentCart.");
  }
  const change = planChange(record);
  try {
    await change.run(store.licenceActions);
  } catch (error) {
    if (error instanceof StoreError) {
      throw new RequestError(STORE_FAILED, CHANGE_PROBLEM_MESSAGES[error.problem]);
    }
    throw error;
  }
  const detail = { licence: licenceName(record.licence), keyEnding: record.licence.keyEnding, ...change.detail };
  await recordOnTicket(env, db, member, ref, change.event, detail, now);
}

export async function removeLicenceSite(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef, siteId: string, now: Date): Promise<void> {
  await changeLicence(env, db, member, ref, now, (record) => {
    const site = record.sites.find((candidate) => candidate.id === siteId);
    if (!site) {
      throw notFound("site");
    }
    return { run: (actions) => actions.removeSite(ref.licenceId, site.id), event: "licenceSiteRemoved", detail: { site: site.address } };
  });
}

export async function extendLicence(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef, newExpiry: Date, now: Date): Promise<void> {
  await changeLicence(env, db, member, ref, now, (record) => {
    const oldExpiry = record.licence.expiresAt;
    if (oldExpiry === null) {
      throw new RequestError(409, "This licence never expires.");
    }
    if (!isAllowedExtension(newExpiry, extensionStart(oldExpiry, now))) {
      throw new RequestError(422, "Pick a date after the licence's current one, at most a year later.");
    }
    return {
      run: (actions) => actions.extend(ref.licenceId, newExpiry),
      event: "licenceExtended",
      detail: { oldExpiry, newExpiry: newExpiry.toISOString() },
    };
  });
}

/** The event names the old key's ending: the one that stopped working. */
export async function replaceLicenceKey(env: Env, db: Db, member: SignedInMember, ref: TicketLicenceRef, now: Date): Promise<void> {
  await changeLicence(env, db, member, ref, now, () => {
    return { run: (actions) => actions.replaceKey(ref.licenceId), event: "licenceKeyReplaced", detail: {} };
  });
}
