import type { Db } from "../db/client";
import type { mailboxes } from "../db/schema";
import { addressPart, formatAddress } from "./addresses";
import { getOutboundEmailPolicy } from "../extensions";
import { isUnverifiedSender, PermanentSendError } from "./postmark";
import { sendEmail, type OutgoingEmail, type SentEmail } from "./send";

/**
 * Who email about a mailbox's conversation comes from: agents' replies, automatic
 * replies and the satisfaction-rating email. Every workspace sends through the
 * install's one Postmark server, so the From is the first of these Postmark will send from:
 * 1. The mailbox's support address, once it's confirmed (domain/mailboxes.ts), so no
 *    workspace can send as an address it hasn't shown it reads.
 * 2. The mailbox's inbound (forwarding) address, on the install's inbound domain. It is
 *    also the Reply-To, so the customer's answer comes back to the ticket either way.
 * 3. The install's own address (SYSTEM_EMAIL_FROM).
 * When Postmark refuses a From it hasn't verified (a support domain without its DKIM
 * record, an inbound domain the install never added to Postmark), the email goes again
 * from the next one, so it still reaches the customer.
 *
 * Each email goes through the host's outbound email policy (extensions.ts). When it says no,
 * the email is refused like one Postmark refuses: a reply is marked "Not delivered" with
 * the reason, and nothing tries it again.
 */

type MailboxRow = typeof mailboxes.$inferSelect;

/** The From addresses to try, best first, each once. */
function senderAddresses(env: Env, mailbox: MailboxRow): string[] {
  const candidates: string[] = [];
  if (mailbox.supportAddressConfirmed) {
    candidates.push(mailbox.supportAddress);
  }
  candidates.push(mailbox.forwardingAddress);
  candidates.push(addressPart(env.SYSTEM_EMAIL_FROM));

  const addresses: string[] = [];
  for (const candidate of candidates) {
    const alreadyListed = addresses.some((address) => address.toLowerCase() === candidate.toLowerCase());
    if (!alreadyListed) {
      addresses.push(candidate);
    }
  }
  return addresses;
}

async function sendFromBestAddress(
  env: Env,
  db: Db,
  mailbox: MailboxRow,
  senderName: string,
  email: Omit<OutgoingEmail, "from">,
  now: Date,
): Promise<SentEmail> {
  const addresses = senderAddresses(env, mailbox);
  const lastAddress = addresses[addresses.length - 1];
  const earlierAddresses = addresses.slice(0, -1);

  for (const address of earlierAddresses) {
    const from = formatAddress(senderName, address);
    try {
      return await sendEmail(env, db, { ...email, from }, now);
    } catch (error) {
      if (!isUnverifiedSender(error)) {
        throw error;
      }
      console.warn(`Postmark can't send from ${address} yet; trying the next sender address`, error);
    }
  }
  return sendEmail(env, db, { ...email, from: formatAddress(senderName, lastAddress) }, now);
}

/** Sends `email` as `senderName` at the best address Postmark will send from for this mailbox, if the outbound email policy allows it. */
export async function sendFromMailbox(
  env: Env,
  db: Db,
  mailbox: MailboxRow,
  senderName: string,
  email: Omit<OutgoingEmail, "from">,
  now: Date,
): Promise<SentEmail> {
  const policy = getOutboundEmailPolicy();
  const refusal = await policy.refusal(env, db, mailbox.workspaceId, now);
  if (refusal !== null) {
    throw new PermanentSendError(refusal, null);
  }
  const sent = await sendFromBestAddress(env, db, mailbox, senderName, email, now);
  await policy.recordSent(db, mailbox.workspaceId, now);
  return sent;
}
