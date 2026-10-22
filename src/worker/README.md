# The Worker

Hono on a Cloudflare Worker. It answers `/api/*`; everything else is the dashboard, served as static assets (`wrangler.jsonc` → `assets`, `not_found_handling: "single-page-application"`, so unknown paths get `index.html`). The contract is `src/shared/types.ts` plus the `ApiClient` interface in `src/web/api/client.ts`.

## Layout

```
index.ts            The Hono app, the fetch / scheduled / email handlers, error answers.
env.ts              AppEnv: the bindings (Env, generated into worker-configuration.d.ts) and the context variables.
db/schema.ts        Drizzle schema: one table per entity. migrations/*.sql creates the same tables, by hand.
db/client.ts        openDb(), the Db type, runTogether() for writes that must land together.
auth/               Passwords, session tokens and cookie, the sign-in limit, requireMember / requirePermission.
domain/<area>.ts    The rules, testable without HTTP. Takes (db, member, input, now); returns contract types.
routes/<area>.ts    HTTP only: validate the request, call the domain, return JSON.
lib/                errors.ts (RequestError), validation.ts (zod), ids.ts, time.ts.
jobs/               Background jobs: run-jobs.ts (the cron's loop), handlers.ts (one handler per kind).
email/              Inbound email (Email Routing → receiveEmail). A stub that refuses mail for now.
realtime/           The per-workspace Durable Object (REALTIME). A stub for now.
```

## Conventions

**One route file and one domain module per area.** `routes/tickets.ts` + `domain/tickets.ts`. A route does three things: validate, call the domain, `context.json(result)`. No SQL in routes, no `Context` in domain modules. Mount a new route file in `index.ts` under `memberRoutes` (signed-in) or before it (public).

**Every query is scoped by workspace.** Domain functions take the `SignedInMember` from `context.var.member` (or its `workspace.id`) and filter on `workspace_id`. A record from another workspace is a 404, never a 403, so ids can't be probed. Ids that come in a request (an assignee, a tag) are checked against the workspace before they're stored. `tests/tickets.test.ts` → "workspace isolation" is the pattern to copy.

**Rows become contract types in one place per entity.** `domain/ticket-records.ts` turns ticket and message rows into `TicketSummary`, `Ticket` and `Message`; `domain/agents.ts` does `Agent`; `domain/workspace.ts` does `Workspace` and `Role`. Reuse these; never build the same type twice.

**Shared rules stay shared.** Logic the dashboard or the mock also needs lives in `src/shared/` (`inbox-views.ts`, `passwords.ts`, `trash.ts`, `attachments.ts`…). The Worker imports it; it doesn't copy it. Request input types the Worker validates live in `src/shared/types.ts` too: move them there from `web/api/client.ts` when you build their endpoint (as `TicketPatch` was).

**Errors.** Throw `RequestError(status, message)` (or `notFound("ticket")`, `forbidden()`) from the domain. `index.ts` answers `{ "message": "…" }` with that status, which the web's `ApiError(message, status)` reads. Write the message the way the mock does (`src/web/api/mock`): what happened and what to do. Anything else thrown is a 500 with a generic message. Known gap: messages are English only for now; the dashboard shows them as-is.

**Validation.** zod schemas next to the route, through `jsonBody(schema)` / `queryParams(schema)` (Hono's own validator). Add `satisfies z.ZodType<TheSharedType>` so the schema can't drift from the contract.

**Writes that belong together** go through `runTogether(db, statements)` (one D1 batch). D1 has no transactions for Workers. Helpers that add to a thread (`domain/thread.ts`, `domain/live-chat.ts`) return statements instead of running them, so the caller batches them with its own change.

**Times** are ISO strings in UTC from `isoTime(now)`; take `now: Date` as a parameter so tests can fix it. Never use SQLite's `CURRENT_TIMESTAMP` (it's a different format and sorts wrong against ISO strings).

**Permissions.** `requirePermission("workTickets")` on the route. One role per person; `hasPermission(member, permission)` reads the role's own list. Built-in and custom roles are rows in `roles`.

**Schema changes** are a new file `migrations/000N_<what>.sql` plus the same change in `db/schema.ts`. Never edit a migration that has run. Run `npm run db:migrate:local`; tests apply migrations by themselves.

**Tests** run in the Workers runtime (`@cloudflare/vitest-plugin`, the renamed `vitest-pool-workers`) against a local D1. Build data with `tests/support/world.ts` (fresh ids every time) and call the Worker with `callApi`. `npm test`.

## Auth

- **Passwords:** PBKDF2-SHA-256 with WebCrypto, 100,000 iterations (the Workers maximum), random salt, stored as one string with the iteration count so it can be raised. Rules for new passwords: `src/shared/passwords.ts`.
- **Sessions:** a 256-bit random token in an httpOnly, Secure, SameSite=Lax `__Host-es_session` cookie, 30 days. D1 keeps only the token's SHA-256. No pepper secret: the tokens can't be guessed, and a self-hosted install then needs no secret to deploy.
- **CSRF:** Hono's `csrf()` refuses form-style posts from other sites; JSON from another site needs a CORS preflight this API never grants; the cookie is SameSite=Lax.
- **Sign-in limit:** 5 wrong passwords per email or 20 per IP address in 15 minutes (`auth/sign-in-limit.ts`).
- **Membership:** `requireMember` puts `{ agent, workspace, role }` on the context. An agent in Trash, or still invited, is signed out.

Why this and not a hosted auth service: self-hosting must work from a Deploy to Cloudflare button with nothing else to sign up for, and ShipBench already runs this shape.

## The public REST API (API keys)

Scripts and other tools call the same `/api/*` routes as the dashboard, with an API key instead of the session cookie:

```bash
curl -H "Authorization: Bearer es_live_…" https://your-helpdesk.example.com/api/tickets?view=all
```

- **Keys** are `es_live_` plus 32 random hex characters, created in Settings → API and MCP. The full key is shown once; D1 keeps its SHA-256 (`api_keys.secret_hash`) and its first 12 characters as the `prefix` the list shows. Revoking deletes the row, so the key stops working straight away.
- **What a key may do:** it acts as the agent who created it, in that key's workspace, with that agent's role. Reads and writes follow the role's permissions exactly as in the dashboard (an Agent's key can work tickets but not change settings), and every query stays scoped to the key's workspace. A key stops working if its agent leaves or is moved to Trash. There are no separate read or write scopes: the dashboard's contract has none.
- `requireMember` (`auth/middleware.ts`) accepts either; `context.var.signedInWith` says which. `requireSession` keeps a route dashboard-only: API keys can't list, create or revoke keys, so a leaked key can't mint a spare.
- `last_used_at` is written at most once a minute per key.
- **CSRF:** the CSRF check is skipped for requests with a Bearer key: another site can't send an `Authorization` header without a CORS preflight, which this API never grants, and a key request rides no cookie.

## Background jobs

Rows in `jobs`, worked through by the once-a-minute cron (`jobs/run-jobs.ts`). A handler (`jobs/handlers.ts`, one per `kind`) must be safe to run twice.

- **Claiming** is one `UPDATE … WHERE id IN (SELECT …) RETURNING` statement that marks up to 25 due jobs `running`, stamps them with the cron run's own id (`claimed_by`) and a 10-minute lease. D1 runs a database's writes one at a time, so a single statement is atomic: cron runs that overlap never claim the same job. D1 has no row locks or transactions for Workers; this needs neither.
- **Finishing** checks `claimed_by`, so only the run holding the claim can mark the job done. A run that dies leaves the job `running`; when its lease ends the next run claims it again.
- **Retries** wait 1, 5, 30, 120 and 480 minutes. After the 6th failed try the job is `dead`: never run again, kept with `last_error`. `isLastAttempt(job)` tells a handler it is on its last try.

**Hourly sweeps** run on the second cron (`0 * * * *`), which `scheduled()` in `index.ts` tells apart by `controller.cron`. Auto-close is one: it closes tickets left in Pending in every workspace that has it on.

## Automations

`runAutomations` (`hooks/automations.ts`) runs `domain/automation-engine.ts`, with the mock's rules: the out-of-hours reply first (email and widget-form conversations only), then the enabled rules top to bottom, each seeing what the rules above it did. A rule changes the ticket through `changeTicket` with a `TicketChanger` whose `byRule` is true, so its change has an agent's consequences (rating email on close, webhooks, the assignee's notification, live updates) except one: it never sets off more rules. Saved replies and the out-of-hours reply are thread replies signed with the workspace's name, sent through `sendReplyEmail`. A failing run is logged and never fails the change that set it off. Round-robin turns per team live in `automation_round_robin`.

## Satisfaction ratings

A rating is a `rated` event in the ticket's thread (`domain/satisfaction.ts`), so the thread, the customer's page and the cloud's CSAT report read the same rows. `askForRating` queues a `satisfaction.ask` job for the workspace's delay; when it runs and the ticket is still closed, unrated and not in Trash, `sendSystemEmail` sends the email (`domain/rating-email.ts`).

- **Links:** each email holds a random 256-bit token; `rating_requests` keeps its SHA-256 for 30 days, like sessions and password resets. No signing secret to set: a random token stored as a hash can't be forged either, and it can be expired or replaced. The row's id is the job's, so a job that runs twice replaces its link.
- **Pages** (`routes/rating-pages.ts`, public, at `/api/rate/<token>`): GET shows the choice; only the form's POST records it, so mail systems' link checkers, which open every link, can't rate. In a browser a nonce'd script submits the clicked score straight away, so it is still one click. Then an optional comment. The pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, since the token is in the address.
- After a rating: `ticket_changed`, the `conversation.rated` webhook, and for Bad a `rating_bad` notification to the assignee.
- **`APP_URL`** (a var in `wrangler.jsonc`) is the dashboard's public address, for the links in email a job sends. Set it to your own address when you deploy.

## Webhooks

`emitWebhookEvent(env, db, workspaceId, event, data)` takes the event's `data` (for a conversation, call `emitConversationEvent` in `domain/ticket-effects.ts`) and queues one `webhook.deliver` job per enabled endpoint that subscribes to the event, so deliveries go out within a minute. The body every receiver gets:

```json
{ "id": "evt_…", "type": "conversation.created", "createdAt": "2026-10-22T09:30:00.000Z", "workspaceId": "ws_…", "test": false, "data": { "conversation": { … }, "customer": { … } } }
```

- **Headers:** `ElegantSupport-Event`, `ElegantSupport-Delivery` (the delivery's id in the log) and `ElegantSupport-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" keyed with the endpoint's secret>`. Receivers recompute `v1` over the raw body and refuse timestamps older than a few minutes, so a captured request can't be replayed. Each try is signed afresh.
- **Retries:** a delivery that gets no 2xx within 10 seconds (redirects aren't followed) fails, and the job retries it on the job schedule above. **Auto-disable:** an endpoint whose events run out of retries 5 times in a row is turned off; a delivery that works, or turning it back on, resets the count (`failed_events_in_row`).
- **Log:** every try, test event and resend is a row in `webhook_deliveries`; each endpoint keeps its newest 50.
- **SSRF:** endpoints must be https on a public host: `localhost`, `*.localhost`, `*.local`, `*.internal`, private, loopback, link-local and CGNAT IPv4 addresses, IPv6 literals and URLs with credentials are refused when saved and again before each send (`lib/webhook-urls.ts`). A Worker's `fetch` leaves through Cloudflare's network, which can't reach a deployer's private network, so a public name that resolves to a private address gets nowhere either.
- The secret is kept in plain text, because it signs every delivery; the API shows it once and then only its last four characters.

## Seams for the next pieces

**Cross-area hooks** (`hooks/`): one file per owning area. The owner fills in the bodies; every other area only calls them.

| File                   | Functions                                            | Owner       |
| ---------------------- | ---------------------------------------------------- | ----------- |
| `hooks/realtime.ts`    | `publishLiveEvent`, `notifyAgent`                    | realtime    |
| `hooks/automations.ts` | `runAutomations`, `emitWebhookEvent`, `askForRating` | automations |
| `hooks/email.ts`       | `sendReplyEmail`, `sendSystemEmail`                  | email       |

| Piece                                       | Where it plugs in                                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Realtime (live events, presence, live chat) | `realtime/workspace-realtime.ts` (binding `REALTIME`). Browser SSE → Worker → the Durable Object's hibernating WebSockets.                                               |
| Inbound email                               | `email/receive-email.ts`, called by `email()` in `index.ts`. Add an Email Routing rule that sends the support addresses to this Worker.                                  |
| Background jobs                             | Add a handler to `jobs/handlers.ts`; queue work with `enqueueJob(db, workspaceId, kind, payload, runAt)`. The cron (`* * * * *`) runs `runDueJobs`.                      |
| Satisfaction ratings, automation rules      | Already called: `domain/ticket-effects.ts` runs the hooks after every ticket change (rating on close, "status changed" rules, webhooks). Fill in the hook bodies.        |
| Files (attachments, images)                 | Binding `FILES` (R2). The demo's seeded attachments point at `public/demo-files`.                                                                                        |
| Workspace settings                          | `workspace_settings`: one JSON row per kind (`helpCentre`, `widget`, `ai`, `satisfaction`, `businessHours`, `autoClose`), read and written by that area's domain module. |
| Secrets (outbound email key, …)             | `wrangler secret put NAME`; document each in this file and in a `.dev.vars.example`. None exist yet.                                                                     |

## Tickets: what other areas call

- **A customer's message** (inbound email, the widget): `addCustomerMessage` in `domain/customer-messages.ts`. It reopens a closed ticket, ends a snooze early, runs the "customer replied" rules and notifies the assignee. Don't append customer messages any other way.
- **A new ticket's number:** `nextTicketNumber(workspaceId)` in `domain/conversations.ts`, worked out inside the INSERT so two new tickets can't share one.
- **Files on a message:** upload first (an `attachments` row with no `message_id`), then pass the ids; `findUploadedFiles` and `addThreadMessage` in `domain/thread.ts` link them.
- **Trash:** one entry per kind in `domain/trash-kinds.ts` (table, permission, what follows the record in and out). The daily cron (`0 3 * * *`) deletes for good what has been in Trash for 30 days.
- **Snooze:** setting `snoozedUntil` queues a `snooze.end` job (`domain/snooze.ts`); the job ignores itself if the ticket was snoozed again or woken early.

## What isn't built yet

The HTTP client (`src/web/api/http/`) answers every `ApiClient` method the Worker doesn't serve with a 501, one file per area; replace a method's `notBuilt(…)` line when you build it.
