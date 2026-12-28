import type { CustomerRating, SatisfactionScore, SatisfactionSettings, Ticket } from "../../../shared/types";
import { ratingOf, SATISFACTION_DELAY_HOURS } from "../../../shared/satisfaction";
import { ApiError } from "../client";
import { demoRatings, satisfactionSettings } from "./rating-fixtures";
import { isAssignedToMe, notify, publishChange } from "./live-chat";
import { appendMessage, store } from "./store";
import { notTrashed } from "./trash";

/**
 * Satisfaction ratings in the mock. A rating is a "rated" event in its
 * ticket's thread, so the thread, the Overview card, the customer's page and
 * any reports read the same data.
 *
 * Try it: close a ticket that has no rating yet. In the demo the customer
 * answers the rating email about 12 seconds later, whatever delay is set;
 * the Worker will send the email after the real delay.
 */

const DEMO_ANSWER_MS = 12_000;
const MAX_QUESTION_LENGTH = 120;

let settings: SatisfactionSettings = { ...satisfactionSettings };
let nextDemoRating = 0;

export function getSatisfactionSettings(): SatisfactionSettings {
  return settings;
}

export function saveSatisfactionSettings(changes: Partial<SatisfactionSettings>): SatisfactionSettings {
  const input = { ...settings, ...changes };
  const question = input.question.trim();
  if (input.enabled && question === "") {
    throw new ApiError("Write the question customers are asked.", 400);
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new ApiError(`Keep the question to ${MAX_QUESTION_LENGTH} characters.`, 400);
  }
  if (!SATISFACTION_DELAY_HOURS.includes(input.delayHours)) {
    throw new ApiError("Pick when the email goes out from the list.", 400);
  }
  settings = { ...input, question };
  return settings;
}

function ratingFromTicket(ticket: Ticket): CustomerRating | null {
  const rated = ratingOf(ticket.messages);
  if (!rated) {
    return null;
  }
  return {
    ...rated.rating,
    ticketId: ticket.id,
    ticketNumber: ticket.number,
    ticketSubject: ticket.subject,
    ticketStatus: ticket.status,
    ticketSnoozedUntil: ticket.snoozedUntil,
    ratedAt: rated.ratedAt,
  };
}

function newestFirst(a: CustomerRating, b: CustomerRating): number {
  return b.ratedAt.localeCompare(a.ratedAt);
}

export function listCustomerRatings(customerId: string): CustomerRating[] {
  const ratings: CustomerRating[] = [];
  for (const ticket of notTrashed(store.tickets)) {
    if (ticket.customerId !== customerId) {
      continue;
    }
    const rating = ratingFromTicket(ticket);
    if (rating) {
      ratings.push(rating);
    }
  }
  return ratings.sort(newestFirst);
}

/** Every score given since the date, for reports. Conversations in Trash don't count. */
export function scoresSince(since: Date): SatisfactionScore[] {
  const scores: SatisfactionScore[] = [];
  for (const ticket of notTrashed(store.tickets)) {
    const rated = ratingOf(ticket.messages);
    if (rated && new Date(rated.ratedAt) >= since) {
      scores.push(rated.rating.score);
    }
  }
  return scores;
}

function canBeRated(ticket: Ticket): boolean {
  return settings.enabled && ticket.status === "closed" && ticket.trashedAt === null && ratingOf(ticket.messages) === null;
}

/** Only a conversation someone answered is asked about, as in the Worker. The out-of-hours reply doesn't count. */
function hasBeenAnswered(ticket: Ticket): boolean {
  return ticket.messages.some((message) => message.kind === "reply" && message.authorId !== "automation");
}

/** The customer answers the rating email: the next demo rating, without its comment when comments are off. */
function answerRatingEmail(ticket: Ticket): void {
  if (!canBeRated(ticket)) {
    return;
  }
  const demo = demoRatings[nextDemoRating % demoRatings.length];
  nextDemoRating += 1;
  let comment = "";
  if (settings.askForComment) {
    comment = demo.comment;
  }
  const message = appendMessage(ticket, { kind: "event", authorId: ticket.customerId, authorName: ticket.customerName, body: "", event: "rated" });
  message.rating = { score: demo.score, comment };
  publishChange(ticket);
  if (demo.score === "bad") {
    tellAssigneeAboutBadRating(ticket, comment);
  }
}

/** A Bad rating is worth a look, so the assignee hears about it. The mock only holds the signed-in agent's notifications. */
function tellAssigneeAboutBadRating(ticket: Ticket, comment: string): void {
  if (!isAssignedToMe(ticket)) {
    return;
  }
  let body = ticket.subject;
  if (comment !== "") {
    body = comment;
  }
  notify("rating_bad", ticket, `${ticket.customerName} rated the conversation Bad`, body);
}

/**
 * Called when a ticket is closed. Asks the customer to rate it, unless
 * ratings are off, they already rated it or nobody answered them. If the ticket is reopened,
 * trashed or rated before the answer comes, nothing is added.
 */
export function askForRating(ticket: Ticket): void {
  if (!canBeRated(ticket) || !hasBeenAnswered(ticket)) {
    return;
  }
  setTimeout(() => answerRatingEmail(ticket), DEMO_ANSWER_MS);
}
