import type { ConversationRecipient, Customer, NewConversationInput, Ticket } from "../../../shared/types";
import { isValidEmail } from "../../lib/validation";
import { ApiError } from "../client";
import { uploadedAttachments } from "./attachments";
import { signatureForMessage } from "./profile";
import { appendMessage, currentAgent, newId, nextTicketNumber, notFound, store } from "./store";

/** An agent starting an email conversation, as the Worker will: find or create the customer, then the ticket and its first message. */

function newCustomer(email: string): Customer {
  // The customer's name isn't known yet, so they go by the start of their address until they reply or someone edits them.
  const customer: Customer = {
    id: newId("cu"),
    name: email.split("@")[0],
    email,
    company: null,
    createdAt: new Date().toISOString(),
    ticketCount: 0,
    lastSeenAt: null,
    trashedAt: null,
  };
  store.customers = [...store.customers, customer];
  return customer;
}

/** The customer behind an email address: the one who already has it, or a new one. */
function customerForEmail(rawEmail: string): Customer {
  const email = rawEmail.trim();
  if (!isValidEmail(email)) {
    throw new ApiError(`“${email}” isn't an email address. Check it and try again.`, 422);
  }
  const existing = store.customers.find((customer) => customer.email.toLowerCase() === email.toLowerCase());
  if (existing && existing.trashedAt !== null) {
    throw new ApiError(`${existing.name} is in Trash. Restore them from Trash first.`, 409);
  }
  if (existing) {
    return existing;
  }
  return newCustomer(email);
}

function recipientCustomer(to: ConversationRecipient): Customer {
  if (to.kind === "email") {
    return customerForEmail(to.email);
  }
  const customer = store.customers.find((candidate) => candidate.id === to.customerId) ?? notFound("customer");
  if (customer.trashedAt !== null) {
    throw new ApiError(`${customer.name} is in Trash. Restore them from Trash first.`, 409);
  }
  return customer;
}

function checkInput(input: NewConversationInput): void {
  if (input.subject.trim() === "") {
    throw new ApiError("Add a subject before sending.", 422);
  }
  if (input.body.trim() === "" && input.attachmentIds.length === 0) {
    throw new ApiError("Write a message before sending.", 422);
  }
  store.mailboxes.find((mailbox) => mailbox.id === input.mailboxId) ?? notFound("mailbox");
}

export function startConversation(input: NewConversationInput): Ticket {
  checkInput(input);
  const attachments = uploadedAttachments(input.attachmentIds);
  const customer = recipientCustomer(input.to);
  const me = currentAgent();
  const now = new Date().toISOString();
  const ticket: Ticket = {
    id: newId("tk"),
    number: nextTicketNumber(),
    subject: input.subject.trim(),
    status: input.status,
    priority: "normal",
    assignee: input.assignee,
    mailboxId: input.mailboxId,
    channel: "email",
    chat: null,
    snoozedUntil: null,
    mergedInto: null,
    customerEmailConfirmed: true,
    tagIds: input.tagIds,
    customerId: customer.id,
    customerName: customer.name,
    preview: "",
    lastMessageAt: now,
    createdAt: now,
    unread: false,
    messageCount: 0,
    trashedAt: null,
    messages: [],
  };
  const message = appendMessage(ticket, { kind: "reply", authorId: me.id, authorName: me.name, body: input.body.trim(), event: null });
  message.attachments = attachments;
  message.signature = signatureForMessage(ticket, "reply");
  customer.ticketCount += 1;
  store.tickets = [ticket, ...store.tickets];
  return ticket;
}
