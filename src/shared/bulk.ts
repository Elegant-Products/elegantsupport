/**
 * Bulk changes from the ticket list. Each ticket changes through the same path as
 * changing one ticket, which takes a dozen or more database queries with its
 * consequences (webhooks, rules, the rating email), and D1 allows 1,000 queries per
 * Worker invocation on the Workers Paid plan. So one request changes at most this many
 * tickets, and the dashboard sends a bigger selection in several requests.
 */
export const MAX_BULK_TICKETS_PER_REQUEST = 25;
