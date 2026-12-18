import type { SatisfactionRating, SatisfactionSettings } from "../../../shared/types";

/** Example satisfaction ratings for the mock. The ratings sit in the ticket threads in fixtures.ts as "rated" events. */

export const satisfactionSettings: SatisfactionSettings = {
  enabled: true,
  question: "How would you rate the help you received?",
  askForComment: true,
  delayHours: 24,
};

/** What each "rated" event in fixtures.ts holds, by the event's message id. */
export const ratingsByMessage: Record<string, SatisfactionRating> = {
  // Kwame rated his chat in the widget as soon as it ended.
  tk_1044_m7: { score: "good", comment: "" },
  tk_1034_m4: { score: "good", comment: "Quick and clear, thank you." },
  // Ava's Kanban board was only partly fixed; during the demo she replies and the ticket reopens.
  tk_1033_m3: {
    score: "okay",
    comment: "The smaller projects show everything now. Our biggest board still looks short, so I'll check again after the next update.",
  },
};

/** How customers answer the rating email during the demo, in turn. */
export const demoRatings: SatisfactionRating[] = [
  { score: "good", comment: "Fast and friendly, thanks for sorting it out." },
  { score: "bad", comment: "The ticket was closed before the fix worked for us." },
  { score: "okay", comment: "Got there in the end, but it took a few emails." },
  { score: "good", comment: "" },
];
