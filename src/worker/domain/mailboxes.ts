import { and, asc, eq, sql } from "drizzle-orm";
import { firstFreeAddress } from "../../shared/inbound-address";
import { outboundStatusOf } from "../../shared/sender-domain";
import type { Id, InboundEmailSetup, Mailbox, SenderDnsRecord, SenderDomain } from "../../shared/types";
import type { Db } from "../db/client";
import { mailboxes } from "../db/schema";
import { domainOf } from "../email/addresses";
import { findOrAddDomain, verifyDomain, type PostmarkDomain } from "../email/postmark";
import type { SignedInMember } from "../env";
import { getInboundAddressPlan } from "../extensions";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * Mailboxes: the support addresses customers write to. Each gets an inbound address
 * on the install's inbound domain (or the host's, through extensions.ts), where the
 * support address's mail is forwarded. With a Postmark account token, each support
 * address's domain also shows the DNS records that let replies be sent from it.
 */

type MailboxRow = typeof mailboxes.$inferSelect;

function toMailbox(row: MailboxRow): Mailbox {
  return {
    id: row.id,
    name: row.name,
    supportAddress: row.supportAddress,
    forwardingAddress: row.forwardingAddress,
    forwardingVerified: row.forwardingVerified,
    outboundStatus: row.outboundStatus,
  };
}

export async function listMailboxes(db: Db, member: SignedInMember): Promise<Mailbox[]> {
  const rows = await db.select().from(mailboxes).where(eq(mailboxes.workspaceId, member.workspace.id)).orderBy(asc(mailboxes.createdAt));
  const list: Mailbox[] = [];
  for (const row of rows) {
    list.push(toMailbox(row));
  }
  return list;
}

export function getInboundEmailSetup(env: Env): InboundEmailSetup {
  return getInboundAddressPlan().setup(env);
}

/**
 * The addresses that start with the name and end with the domain. Inbound addresses
 * are unique across the whole install, since mail finds its mailbox by them. (D1
 * refuses LIKE patterns over 50 bytes, so the ends are compared directly.)
 */
async function takenAddresses(db: Db, localPart: string, domain: string): Promise<Set<string>> {
  const ending = `@${domain}`;
  const startsWithName = sql`substr(${mailboxes.forwardingAddress}, 1, ${localPart.length}) = ${localPart}`;
  const endsWithDomain = sql`substr(${mailboxes.forwardingAddress}, ${-ending.length}) = ${ending}`;
  const rows = await db.select({ address: mailboxes.forwardingAddress }).from(mailboxes).where(and(startsWithName, endsWithDomain));
  const taken = new Set<string>();
  for (const row of rows) {
    taken.add(row.address);
  }
  return taken;
}

async function checkSupportAddressIsFree(db: Db, workspaceId: Id, supportAddress: string): Promise<void> {
  const existing = await db.query.mailboxes.findFirst({
    where: and(eq(mailboxes.workspaceId, workspaceId), sql`lower(${mailboxes.supportAddress}) = ${supportAddress.toLowerCase()}`),
  });
  if (existing) {
    throw new RequestError(409, `The ${existing.name} mailbox already uses ${supportAddress}.`);
  }
}

/**
 * Adds a mailbox. Its inbound address starts unverified; the first email that arrives
 * verifies it. With a Postmark account token, its domain is added at Postmark too,
 * so the DNS records are ready to show.
 */
export async function createMailbox(env: Env, db: Db, member: SignedInMember, input: { name: string; supportAddress: string }, now: Date): Promise<Mailbox> {
  const workspaceId = member.workspace.id;
  const supportAddress = input.supportAddress.trim();
  await checkSupportAddressIsFree(db, workspaceId, supportAddress);
  const plan = getInboundAddressPlan();
  const domain = plan.setup(env).domain.toLowerCase();
  const localPart = plan.localPart(member.workspace, supportAddress);
  const forwardingAddress = firstFreeAddress(localPart, domain, await takenAddresses(db, localPart, domain));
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
      outboundStatus,
      createdAt: isoTime(now),
    })
    .returning();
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
    console.error("ElegantSupport couldn't add the sender domain at Postmark", error);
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
