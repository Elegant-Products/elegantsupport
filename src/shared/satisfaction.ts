import type { Message, SatisfactionRating, SatisfactionScore } from "./types";

/**
 * Satisfaction ratings rules the dashboard and the Worker share: when the
 * rating email can go out, where a conversation's rating lives, and how
 * ratings add up to a CSAT score.
 */

/** The delays an admin can pick between a ticket closing and the rating email, in hours. */
export const SATISFACTION_DELAY_HOURS = [0, 1, 4, 24, 72];

/** Every score, best first. */
export const SATISFACTION_SCORES: SatisfactionScore[] = ["good", "okay", "bad"];

/** A conversation's rating and when it was given, read from its "rated" event. */
export interface RatingEvent {
  rating: SatisfactionRating;
  ratedAt: string;
}

/** The conversation's rating, or null when the customer hasn't rated it. If there were ever two, the newest counts. */
export function ratingOf(messages: Message[]): RatingEvent | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.event === "rated" && message.rating) {
      return { rating: message.rating, ratedAt: message.createdAt };
    }
  }
  return null;
}

/** CSAT: the share of ratings that were Good, 0–100 and rounded. Null when there are no ratings to count. */
export function satisfactionPercent(scores: SatisfactionScore[]): number | null {
  if (scores.length === 0) {
    return null;
  }
  let good = 0;
  for (const score of scores) {
    if (score === "good") {
      good += 1;
    }
  }
  return Math.round((good / scores.length) * 100);
}
