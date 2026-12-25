import { and, asc, eq, gt, not, sql } from "drizzle-orm";
import { outboundStatusOf } from "../../shared/sender-domain";
import type { Id, InboundEmailSetup, Mailbox, MailboxConfirmationLink, SenderDnsRecord, SenderDomain, Workspace } from "../../shared/types";
import { hashToken } from "../auth/tokens";
import { runTogether, type Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { mailboxConfirmations, mailboxes, workspaces } from "../db/schema";
import { domainOf } from "../email/addresses";
import { findOrAddDomain, verifyDomain, type PostmarkDomain } from "../email/postmark";
import type { SignedInMember } from "../env";
import { getInboundAddressPlan, type InboundAddressPlan } from "../extensions";
import { sendAccountEmail } from "../hooks/email";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Mailboxes: the support addresses customers write to. Each gets an inbound address
 * on the install's inbound domain (or the host's, through extensions.ts), where the
 * support address's mail is forwarded. With a Postmark account token, each support
 * address's domain also shows the DNS records that let replies be sent from it.
 *
 * Every workspace sends through the install's one email provider, so a support address
 * must be confirmed before replies go out from it: a link is emailed to the address,
 * and whoever reads that inbox opens it (like an email change). Until then replies go
 * out from the install's own address (email/reply-email.ts). A confirmed address
 * belongs to one workspace at most, across the install.
 */

const CONFIRMATION_LINK_MINUTES = 24 * 60;
/** One confirmation email a minute per mailbox, so Resend can't be used to flood an inbox. */
const MINUTES_BETWEEN_CONFIRMATIONS = 1;

type MailboxRow = typeof mailboxes.$inferSelect;

function toMailbox(row: MailboxRow): Mailbox {
  return {
    id: row.id,
    name: row.name,
    supportAddress: row.supportAddress,
    forwardingAddress: row.forwardingAddress,
    forwardingVerified: row.forwardingVerified,
    supportAddressConfirmed: row.supportAddressConfirmed,
    outboundStatus: row.outboundStatus,
  };
}

export async function listMailboxes(db: Db, workspaceId: Id): Promise<Mailbox[]> {
  const rows = await db.select().from(mailboxes).where(eq(mailboxes.workspaceId, workspaceId)).orderBy(asc(mailboxes.createdAt));
  const list: Mailbox[] = [];
  for (const row of rows) {
    list.push(toMailbox(row));
  }
  return list;
}

export function getInboundEmailSetup(env: Env): InboundEmailSetup {
  return getInboundAddressPlan().setup(env);
}

/** More tries than any real install needs; a plan that never finds a free name stops here. */
const MAX_ADDRESS_ATTEMPTS = 100;

/**
 * The plan's first name that isn't taken on the domain. Inbound addresses are unique
 * across the whole install, since mail finds its mailbox by them.
 */
async function freeInboundAddress(db: Db, plan: InboundAddressPlan, workspace: Workspace, supportAddress: string, domain: string): Promise<string> {
  for (let attempt = 1; attempt <= MAX_ADDRESS_ATTEMPTS; attempt += 1) {
    const address = `${plan.localPart(workspace, supportAddress, attempt)}@${domain}`;
    const taken = await db.query.mailboxes.findFirst({ columns: { id: true }, where: eq(mailboxes.forwardingAddress, address) });
    if (!taken) {
      return address;
    }
  }
  throw new RequestError(409, "We couldn't find a free inbound address for this mailbox. Try again, or use another support address.");
}

function hasAddress(supportAddress: string) {
  return sql`lower(${mailboxes.supportAddress}) = ${supportAddress.toLowerCase()}`;
}

/** The mailbox, in any open workspace, that has confirmed this address. There's one at most. */
async function findConfirmedMailbox(db: Db, supportAddress: string): Promise<MailboxRow | undefined> {
  return db.query.mailboxes.findFirst({
    where: and(hasAddress(supportAddress), eq(mailboxes.supportAddressConfirmed, true), inOpenWorkspace(mailboxes.workspaceId)),
  });
}

const CONFIRMED_ELSEWHERE = "Another workspace has already confirmed this address. Use a different one.";

async function checkSupportAddressIsFree(db: Db, workspaceId: Id, supportAddress: string): Promise<void> {
  const existing = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), hasAddress(supportAddress)) });
  if (existing) {
    throw new RequestError(409, `The ${existing.name} mailbox already uses ${supportAddress}.`);
  }
  if (await findConfirmedMailbox(db, supportAddress)) {
    throw new RequestError(409, CONFIRMED_ELSEWHERE);
  }
}

/**
 * Adds a mailbox. Its inbound address starts unverified; the first email that arrives
 * verifies it. Its support address starts unconfirmed, and the confirmation link is
 * emailed to it. With a Postmark account token, its domain is added at Postmark too,
 * so the DNS records are ready to show.
 */
export async function createMailbox(env: Env, db: Db, member: SignedInMember, input: { name: string; supportAddress: string }, now: Date): Promise<Mailbox> {
  const workspaceId = member.workspace.id;
  const supportAddress = input.supportAddress.trim();
  await checkSupportAddressIsFree(db, workspaceId, supportAddress);
  const plan = getInboundAddressPlan();
  const domain = plan.setup(env).domain.toLowerCase();
  const forwardingAddress = await freeInboundAddress(db, plan, member.workspace, supportAddress, domain);
  const outboundStatus = await initialOutboundStatus(env, supportAddress);
  const [row] = await db
    .insert(mailboxes)
    .values({
      id: newId("mb"),
      workspaceId,
      name: input.name.trim(),
      supportAddress,
      forwardingAddress,
      forwardingVerified: false,
      supportAddressConfirmed: false,
      outboundStatus,
      createdAt: isoTime(now),
    })
    .returning();
  await sendConfirmationLink(env, db, member.workspace, row, now);
  return toMailbox(row);
}

/** Without an account token, nothing here knows how sending is set up. Postmark being unreachable doesn't stop the mailbox. */
async function initialOutboundStatus(env: Env, supportAddress: string): Promise<Mailbox["outboundStatus"]> {
  const accountToken = env.POSTMARK_ACCOUNT_TOKEN;
  if (!accountToken) {
    return "not_configured";
  }
  try {
    const domain = await findOrAddDomain(accountToken, domainOf(supportAddress));
    return outboundStatusOf(toSenderDomain(domain));
  } catch (error) {
    console.error("Elegant Support couldn't add the sender domain at Postmark", error);
    return "not_configured";
  }
}

// ---------- Sender domain (DKIM and Return-Path) ----------

/** Postmark shows a new DKIM key as "pending" until its record is found; either way it's the record to add. */
function toSenderDomain(domain: PostmarkDomain): SenderDomain {
  const dkim: SenderDnsRecord = {
    purpose: "dkim",
    type: "TXT",
    host: domain.DKIMHost || domain.DKIMPendingHost,
    value: domain.DKIMTextValue || domain.DKIMPendingTextValue,
    verified: domain.DKIMVerified,
  };
  const returnPath: SenderDnsRecord = {
    purpose: "returnPath",
    type: "CNAME",
    host: domain.ReturnPathDomain,
    value: domain.ReturnPathDomainCNAMEValue,
    verified: domain.ReturnPathDomainVerified,
  };
  return { domain: domain.Name, records: [dkim, returnPath] };
}

async function findMailboxRow(db: Db, member: SignedInMember, mailboxId: Id): Promise<MailboxRow> {
  const row = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, member.workspace.id), eq(mailboxes.id, mailboxId)) });
  if (!row) {
    throw notFound("mailbox");
  }
  return row;
}

async function saveOutboundStatus(db: Db, row: MailboxRow, domain: SenderDomain): Promise<void> {
  const status = outboundStatusOf(domain);
  if (status !== row.outboundStatus) {
    await db.update(mailboxes).set({ outboundStatus: status }).where(eq(mailboxes.id, row.id));
  }
}

/** The DNS records the support address's domain needs, as Postmark last checked them. Null when no Postmark account token is set. */
export async function getSenderDomain(env: Env, db: Db, member: SignedInMember, mailboxId: Id): Promise<SenderDomain | null> {
  const row = await findMailboxRow(db, member, mailboxId);
  const accountToken = env.POSTMARK_ACCOUNT_TOKEN;
  if (!accountToken) {
    return null;
  }
  const domain = toSenderDomain(await findOrAddDomain(accountToken, domainOf(row.supportAddress)));
  await saveOutboundStatus(db, row, domain);
  return domain;
}

/** Asks Postmark to look the records up now. */
export async function verifySenderDomain(env: Env, db: Db, member: SignedInMember, mailboxId: Id): Promise<SenderDomain> {
  const row = await findMailboxRow(db, member, mailboxId);
  const accountToken = env.POSTMARK_ACCOUNT_TOKEN;
  if (!accountToken) {
    throw new RequestError(409, "Checking DNS records needs a Postmark account token. Set POSTMARK_ACCOUNT_TOKEN on the Worker.");
  }
  const found = await findOrAddDomain(accountToken, domainOf(row.supportAddress));
  const domain = toSenderDomain(await verifyDomain(accountToken, found.ID));
  await saveOutboundStatus(db, row, domain);
  return domain;
}

// ---------- Confirming the support address ----------

/** Replaces any earlier link for the mailbox with a new one, and emails it to the support address. */
async function sendConfirmationLink(env: Env, db: Db, workspace: Workspace, mailbox: MailboxRow, now: Date): Promise<void> {
  const confirmationId = newId("mbc");
  await runTogether(db, [
    db.delete(mailboxConfirmations).where(eq(mailboxConfirmations.mailboxId, mailbox.id)),
    db.insert(mailboxConfirmations).values({
      id: confirmationId,
      tokenHash: null,
      workspaceId: workspace.id,
      mailboxId: mailbox.id,
      createdAt: isoTime(now),
      expiresAt: isoTime(minutesFrom(now, CONFIRMATION_LINK_MINUTES)),
    }),
  ]);
  await sendAccountEmail(env, {
    kind: "mailboxConfirmation",
    workspaceId: workspace.id,
    to: mailbox.supportAddress,
    confirmationId,
    workspaceName: workspace.name,
  });
}

async function sentLinkRecently(db: Db, mailboxId: Id, now: Date): Promise<boolean> {
  const since = isoTime(minutesFrom(now, -MINUTES_BETWEEN_CONFIRMATIONS));
  const recent = await db.query.mailboxConfirmations.findFirst({
    columns: { id: true },
    where: and(eq(mailboxConfirmations.mailboxId, mailboxId), gt(mailboxConfirmations.createdAt, since)),
  });
  return recent !== undefined;
}

/** Settings → Mailboxes → Resend: a fresh link to the support address; the earlier one stops working. */
export async function resendMailboxConfirmation(env: Env, db: Db, member: SignedInMember, mailboxId: Id, now: Date): Promise<Mailbox> {
  const row = await findMailboxRow(db, member, mailboxId);
  if (row.supportAddressConfirmed) {
    throw new RequestError(409, "This address is confirmed already.");
  }
  if (await sentLinkRecently(db, row.id, now)) {
    throw new RequestError(429, "We sent a link less than a minute ago. Check the inbox, or wait a minute and send another.");
  }
  await sendConfirmationLink(env, db, member.workspace, row, now);
  return toMailbox(row);
}

async function findConfirmation(db: Db, token: string) {
  const [row] = await db
    .select({ confirmation: mailboxConfirmations, mailbox: mailboxes, workspaceName: workspaces.name })
    .from(mailboxConfirmations)
    .innerJoin(mailboxes, eq(mailboxes.id, mailboxConfirmations.mailboxId))
    .innerJoin(workspaces, eq(workspaces.id, mailboxConfirmations.workspaceId))
    .where(eq(mailboxConfirmations.tokenHash, await hashToken(token)));
  if (!row) {
    throw notFound("link");
  }
  return row;
}

/** Opened signed out, from the support address's inbox. */
export async function getMailboxConfirmationLink(db: Db, token: string, now: Date): Promise<MailboxConfirmationLink> {
  const row = await findConfirmation(db, token);
  if (row.confirmation.expiresAt <= isoTime(now)) {
    return { status: "expired" };
  }
  return { status: "valid", supportAddress: row.mailbox.supportAddress, workspaceName: row.workspaceName };
}

/** Replies from the mailbox go out from its support address from now on. */
export async function confirmMailbox(db: Db, token: string, now: Date): Promise<void> {
  const row = await findConfirmation(db, token);
  if (row.confirmation.expiresAt <= isoTime(now)) {
    throw new RequestError(410, "This link has expired. Send a new one from Settings → Mailboxes.");
  }
  // Another workspace may have confirmed the address while the link waited.
  const taken = await findConfirmedMailbox(db, row.mailbox.supportAddress);
  if (taken && taken.id !== row.mailbox.id) {
    throw new RequestError(409, CONFIRMED_ELSEWHERE);
  }
  await runTogether(db, [
    // Only one mailbox can have it confirmed. A closed workspace's gives it up, and confirms it again if it's restored.
    db
      .update(mailboxes)
      .set({ supportAddressConfirmed: false })
      .where(and(hasAddress(row.mailbox.supportAddress), not(inOpenWorkspace(mailboxes.workspaceId)))),
    db.update(mailboxes).set({ supportAddressConfirmed: true }).where(eq(mailboxes.id, row.mailbox.id)),
    db.delete(mailboxConfirmations).where(eq(mailboxConfirmations.mailboxId, row.mailbox.id)),
  ]);
}
