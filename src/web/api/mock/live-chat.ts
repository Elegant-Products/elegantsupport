import type { LiveEvent, NotificationKind, Ticket } from "../../../shared/types";
import * as data from "./fixtures";
import { firstLine } from "../../../shared/message-preview";
import { deliverNotification } from "./notifications";
import { endSnooze, snoozesDue } from "./snooze";
import { startsAsNewWorkspace } from "./new-workspace";
import { showsOnlyThePage } from "../../embed";
import { appendMessage, currentAgent, newId, nextTicketNumber, store } from "./store";
import { runAutomations } from "./automation-engine";

/**
 * The live side of the mock: what the Worker will push over a WebSocket.
 * - A customer in an active chat types for a moment, then answers each reply.
 * - One new chat arrives about 20 seconds after the page loads, once the agent is online.
 * - About 40 seconds after the page loads, a customer replies to their closed ticket, which reopens it.
 * - Every few seconds, snoozed tickets whose time has come return to Open.
 * Each new customer message also adds a notification, so the bell ticks.
 */

type Listener = (event: LiveEvent) => void;

const listeners = new Set<Listener>();

function publish(event: LiveEvent): void {
  for (const listener of listeners) {
    listener(event);
  }
}

/** Tells the dashboard a ticket changed. Satisfaction ratings (satisfaction.ts) use it too. */
export function publishChange(ticket: Ticket): void {
  publish({ type: "ticket_changed", ticketId: ticket.id });
}

/**
 * Delivers a notification and tells the dashboard, so the bell ticks and the
 * sound plays, as the agent chose. The demo has no devices to push to. Every
 * notification the mock sends comes through here.
 */
export function notify(kind: NotificationKind, ticket: Ticket, title: string, body: string): void {
  const { notification, delivery } = deliverNotification(kind, ticket, title, body);
  const reachesAgent = delivery.inApp || delivery.sound;
  if (reachesAgent) {
    publish({ type: "notification_created", notification, delivery });
  }
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  scheduleArrivingChat();
  scheduleClosedTicketReply();
  scheduleSnoozeChecks();
  return () => {
    listeners.delete(listener);
  };
}

// ---------- Every customer message ----------

export function isAssignedToMe(ticket: Ticket): boolean {
  return ticket.assignee.kind === "agent" && ticket.assignee.agentId === currentAgent().id;
}

/** The ticket opens again, the thread says whose reply did it, and the assignee hears about it. An unassigned ticket only reopens. */
function reopenByCustomerReply(ticket: Ticket, body: string): void {
  ticket.status = "open";
  appendMessage(ticket, { kind: "event", authorId: ticket.customerId, authorName: ticket.customerName, body: "", event: "reopened" });
  // The mock only holds the signed-in agent's notifications, so a ticket assigned to someone else adds none here.
  if (isAssignedToMe(ticket)) {
    notify("ticket_reopened", ticket, `${ticket.customerName} replied to a closed ticket`, firstLine(body));
  }
}

/**
 * Adds a message from the ticket's customer. Every customer message comes
 * through here, so a reply to a closed ticket always reopens it, a reply
 * to a snoozed one always brings it back early, and every reply after the
 * first message runs the "customer replied" automations.
 */
function appendCustomerMessage(ticket: Ticket, body: string): void {
  const isReply = ticket.messages.length > 0;
  appendMessage(ticket, { kind: "customer", authorId: ticket.customerId, authorName: ticket.customerName, body, event: null });
  if (ticket.status === "closed") {
    reopenByCustomerReply(ticket, body);
    runAutomations("status_changed", ticket);
  }
  if (isReply) {
    runAutomations("customer_replied", ticket);
  }
  if (ticket.snoozedUntil !== null) {
    endSnooze(ticket);
  }
}

// ---------- The customer answers ----------

const TYPING_STARTS_MS = 500;
const REPLY_ARRIVES_MS = 2500;

const customerLines = [
  "Okay, give me a second to try that.",
  "Done. That fixed it, thank you!",
  "One more question: do I need to do the same in our other Basecamp projects?",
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
      publish({ type: "customer_typing", ticketId: ticket.id, typing: true });
    }
  }, TYPING_STARTS_MS);

  setTimeout(() => {
    if (!ticket.chat) {
      return;
    }
    ticket.chat.customerTyping = false;
    if (customerCanReply(ticket)) {
      const line = nextCustomerLine();
      appendCustomerMessage(ticket, line);
      notify("customer_message", ticket, `${ticket.customerName} replied`, line);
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
  // A brand-new workspace (?seed=new) has no widget on a site yet, so no chat can arrive.
  // A frame on the marketing site (embed.ts) shows one part of the demo; a chat arriving would only distract.
  if (startsAsNewWorkspace() || showsOnlyThePage) {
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
  runAutomations("conversation_created", ticket);
  publish({ type: "chat_arrived", ticketId: ticket.id, customerName: ticket.customerName });
  notify("chat_started", ticket, `${ticket.customerName} started a chat`, ticket.subject);
}

/** The customer asked the AI teammate for a person, so the chat waits for someone to accept it. */
function buildArrivingChat(): Ticket {
  const customer = data.arrivingChatCustomer;
  const now = new Date().toISOString();
  const ticket: Ticket = {
    id: newId("tk"),
    number: nextTicketNumber(),
    subject: "Campfire updates stopped arriving",
    status: "open",
    priority: "high",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "waiting", customerOnline: true, waitingSince: now, customerTyping: false },
    snoozedUntil: null,
    mergedInto: null,
    customerEmailConfirmed: false,
    tagIds: ["tg_bug"],
    customerId: customer.id,
    customerName: customer.name,
    preview: "",
    lastMessageAt: now,
    createdAt: now,
    unread: true,
    messageCount: 0,
    trashedAt: null,
    messages: [],
  };
  appendCustomerMessage(
    ticket,
    "Hi! Our Campfire stopped getting Assistant's updates yesterday. Status changes still save, but nothing posts to the chat. Can a person take a look?",
  );
  appendMessage(ticket, { kind: "reply", authorId: "ai", authorName: data.authorNameFor("ai"), body: store.aiSettings.handoffMessage, event: null });
  return ticket;
}

// ---------- A customer replies to a closed ticket ----------

const CLOSED_TICKET_REPLY_MS = 40_000;

let closedTicketReplyScheduled = false;

function scheduleClosedTicketReply(): void {
  // A frame on the marketing site (embed.ts) shows one part of the demo; a reply arriving would only distract.
  if (closedTicketReplyScheduled || showsOnlyThePage) {
    return;
  }
  closedTicketReplyScheduled = true;
  setTimeout(deliverClosedTicketReply, CLOSED_TICKET_REPLY_MS);
}

/** Only while the ticket is still closed and out of Trash; if the agent already reopened or replied to it, the customer has nothing to add. */
function deliverClosedTicketReply(): void {
  const followUp = data.closedTicketFollowUp;
  const ticket = store.tickets.find((candidate) => candidate.id === followUp.ticketId);
  if (!ticket || ticket.status !== "closed" || ticket.trashedAt !== null) {
    return;
  }
  appendCustomerMessage(ticket, followUp.body);
  publishChange(ticket);
}

// ---------- Snoozed tickets come back ----------

const SNOOZE_CHECK_MS = 5_000;

let snoozeChecksScheduled = false;

function scheduleSnoozeChecks(): void {
  if (snoozeChecksScheduled) {
    return;
  }
  snoozeChecksScheduled = true;
  setInterval(wakeDueSnoozes, SNOOZE_CHECK_MS);
}

/** Each ticket whose snooze ran out returns to Open, and its assignee hears about it. */
function wakeDueSnoozes(): void {
  for (const ticket of snoozesDue(store.tickets, Date.now())) {
    endSnooze(ticket);
    // The mock only holds the signed-in agent's notifications.
    if (isAssignedToMe(ticket)) {
      notify("snooze_ended", ticket, `${ticket.customerName}'s ticket is back from Snoozed`, ticket.subject);
    }
    publishChange(ticket);
  }
}
