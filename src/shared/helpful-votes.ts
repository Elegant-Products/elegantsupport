import type { HelpfulVotes } from "./types";

/** The answers to "Was this helpful?" on an article, counted. */
export function totalVotes(votes: HelpfulVotes): number {
  return votes.helpful + votes.notHelpful;
}

/** The share of answers that were Yes, 0–100 and rounded. Null when nobody has answered. */
export function helpfulPercent(votes: HelpfulVotes): number | null {
  const total = totalVotes(votes);
  if (total === 0) {
    return null;
  }
  return Math.round((votes.helpful / total) * 100);
}
