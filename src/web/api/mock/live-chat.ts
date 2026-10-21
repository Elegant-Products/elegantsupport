import type { LiveEvent, Ticket } from "../../../shared/types";
import * as data from "./fixtures";
import { appendMessage, currentAgent, newId, store } from "./store";

/**
 * The live side of the mock: what the Worker will push over a WebSocket.
 * - A customer in an active chat types for a moment, then answers each reply.
 * - One new chat arrives about 20 seconds after the page loads, once the agent is online.
 */

type Listener = (event: LiveEvent) => void;

const listeners = new Set<Listener>();

function publish(event: LiveEvent): void {
  for (const listener of listeners) {
    listener(event);
  }
}

function publishChange(ticket: Ticket): void {
  publish({ type: "ticket_changed", ticketId: ticket.id });
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  scheduleArrivingChat();
  return () => {
    listeners.delete(listener);
  };
}

// ---------- The customer answers ----------

const TYPING_STARTS_MS = 500;
const REPLY_ARRIVES_MS = 2500;

const customerLines = [
  "Okay, give me a second to try that.",
  "Done. That fixed it, thank you!",
  "One more question: do I need to do the same on our staging site?",
];
let nextLine = 0;

function nextCustomerLine(): string {
  const line = customerLines[nextLine % customerLines.length];
  nextLine += 1;
  return line;
}

function customerCanReply(ticket: Ticket): boolean {
  return ticket.chat !== null && ticket.chat.status === "active" && ticket.chat.customerOnline;
}

/** After the agent replies in an active chat, the customer types for about two seconds and answers. */
export function simulateCustomerReply(ticket: Ticket): void {
  if (!customerCanReply(ticket)) {
    return;
  }
  setTimeout(() => {
    if (ticket.chat && customerCanReply(ticket)) {
      ticket.chat.customerTyping = true;
      publishChange(ticket);
    }
  }, TYPING_STARTS_MS);

  setTimeout(() => {
    if (!ticket.chat) {
      return;
    }
    ticket.chat.customerTyping = false;
    if (customerCanReply(ticket)) {
      appendMessage(ticket, { kind: "customer", authorId: ticket.customerId, authorName: ticket.customerName, body: nextCustomerLine(), event: null });
    }
    publishChange(ticket);
  }, REPLY_ARRIVES_MS);
}

// ---------- A new chat arrives ----------

const ARRIVAL_DELAY_MS = 20_000;
/** While the agent is away, check again this often; the chat arrives once they're back online. */
const AWAY_RECHECK_MS = 5_000;

let arrivalScheduled = false;

function scheduleArrivingChat(): void {
  if (arrivalScheduled) {
    return;
  }
  arrivalScheduled = true;
  setTimeout(deliverWhenOnline, ARRIVAL_DELAY_MS);
}

function deliverWhenOnline(): void {
  if (currentAgent().availability !== "online") {
    setTimeout(deliverWhenOnline, AWAY_RECHECK_MS);
    return;
  }
  const ticket = buildArrivingChat();
  store.customers = [...store.customers, data.arrivingChatCustomer];
  store.tickets = [ticket, ...store.tickets];
  publish({ type: "chat_arrived", ticketId: ticket.id, customerName: ticket.customerName });
}

function nextTicketNumber(): number {
  let highest = 0;
  for (const ticket of store.tickets) {
    highest = Math.max(highest, ticket.number);
  }
  return highest + 1;
}

/** The customer asked the AI teammate for a person, so the chat waits for someone to accept it. */
function buildArrivingChat(): Ticket {
  const customer = data.arrivingChatCustomer;
  const now = new Date().toISOString();
  const ticket: Ticket = {
    id: newId("tk"),
    number: nextTicketNumber(),
    subject: "Contact form stopped sending notification emails",
    status: "open",
    priority: "high",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "waiting", customerOnline: true, waitingSince: now, customerTyping: false },
    tagIds: ["tg_bug"],
    customerId: customer.id,
    customerName: customer.name,
    preview: "",
    lastMessageAt: now,
    createdAt: now,
    unread: true,
    messageCount: 0,
    messages: [],
  };
  appendMessage(ticket, {
    kind: "customer",
    authorId: customer.id,
    authorName: customer.name,
    body: "Hi! Our contact form stopped sending notification emails yesterday. Entries still save, but nobody gets the email. Can a person take a look?",
    event: null,
  });
  appendMessage(ticket, { kind: "reply", authorId: "ai", authorName: data.authorNameFor("ai"), body: store.aiSettings.handoffMessage, event: null });
  return ticket;
}
