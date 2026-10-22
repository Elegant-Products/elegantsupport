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
email/              Email in (Email Routing → receive-email.ts) and out (send.ts: Postmark, or the dev outbox).
extensions.ts       The Worker's extension points, for a host like the cloud edition.
realtime/           The per-workspace Durable Object (REALTIME) and the SSE relay. See "Realtime" below.
ai/                 The AI teammate: providers, prompts, its three features and the usage log. See "The AI teammate" below.
help-centre/        The public help centre at /help: server-rendered Hono JSX pages, their stylesheet
                    (help-centre.css, built by Vite and linked with ?url) and strings (locales/helpCentreSite).
                    public/help-centre/viewer.js is its only script, the article image viewer.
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

**Permissions.** `requirePermission("workTickets")` on the route. One role per person; `hasPermission(member, permission)` reads the role's own list. Built-in and custom roles are rows in `roles`. The permissions the server knows live in `auth/permissions.ts`: the open app's (from `shared/roles.ts`), plus any an extension adds with `registerPermission({ permission, grantedTo })` after adding it to `RolePermissions` in `shared/types.ts`. `toRole` gives built-in roles their permissions from that registry and drops any stored permission nobody registered.

**Schema changes** are a new file `migrations/000N_<what>.sql` plus the same change in `db/schema.ts`. Never edit a migration that has run. Run `npm run db:migrate:local`; tests apply migrations by themselves.

**Tests** run in the Workers runtime (`@cloudflare/vitest-plugin`, the renamed `vitest-pool-workers`) against a local D1. Build data with `tests/support/world.ts` (fresh ids every time) and call the Worker with `callApi`. `npm test`.

**Account links** (invites, password resets, email-change confirmations) carry a 256-bit random token; D1 keeps only its SHA-256, like sessions. Their pages are public routes (`routes/account-links.ts`), mounted before the membership check, and the emails go out through `sendSystemEmail` (`domain/account-emails.ts` writes them). A password-reset request answers 204 at once and does its work in `waitUntil`, so neither the answer nor its timing says whether the email has an account.

**First-run setup.** While the database has no workspace, `POST /api/install` creates one (`domain/new-workspace.ts`: the built-in roles, the owner, one knowledge base category) and signs the owner in. Once a workspace exists it answers 409 for good.

## Auth

- **Passwords:** PBKDF2-SHA-256 with WebCrypto, 100,000 iterations (the Workers maximum), random salt, stored as one string with the iteration count so it can be raised. Rules for new passwords: `src/shared/passwords.ts`.
- **Sessions:** a 256-bit random token in an httpOnly, Secure, SameSite=Lax `__Host-es_session` cookie, 30 days. D1 keeps only the token's SHA-256. No pepper secret: the tokens can't be guessed, and a self-hosted install then needs no secret to deploy.
- **CSRF:** Hono's `csrf()` refuses form-style posts from other sites; JSON from another site needs a CORS preflight, which this API grants only to the widget's chat endpoints (token, never the cookie); the cookie is SameSite=Lax.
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
| `hooks/ai.ts`          | `answerNewConversation`                              | AI teammate |

| Piece                                       | Where it plugs in                                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Realtime (live events, presence, live chat) | Built: see "Realtime" below.                                                                                                                                             |
| Email                                       | Built: see "Email" below.                                                                                                                                                |
| Background jobs                             | Add a handler to `jobs/handlers.ts`; queue work with `enqueueJob(db, workspaceId, kind, payload, runAt)`. The cron (`* * * * *`) runs `runDueJobs`.                      |
| Satisfaction ratings, automation rules      | Already called: `domain/ticket-effects.ts` runs the hooks after every ticket change (rating on close, "status changed" rules, webhooks). Fill in the hook bodies.        |
| Files (attachments, images)                 | Built: `domain/files.ts`, keys in `lib/storage-keys.ts`. The seed copies `public/demo-files` into the local bucket.                                                      |
| Workspace settings                          | `workspace_settings`: one JSON row per kind (`helpCentre`, `widget`, `ai`, `satisfaction`, `businessHours`, `autoClose`), read and written by that area's domain module. |
| Secrets (outbound email key, …)             | `wrangler secret put NAME`; list each under `secrets.required` in `wrangler.jsonc` and document it below and in `.dev.vars.example`.                                     |

## Secrets

Local development reads them from `.dev.vars` (copy `.dev.vars.example`); production sets each with `npx wrangler secret put NAME`. The tests set their own in `vitest.config.ts`.

| Secret                    | What it's for                                                                                                                                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SETTINGS_ENCRYPTION_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`). `lib/secret-box.ts` encrypts the secrets D1 keeps with it, like the AI teammate's provider key: AES-256-GCM, a fresh IV per value, bound to its workspace and field as additional data. Changing it makes every stored key unreadable. |
| `POSTMARK_SERVER_TOKEN`   | Optional. Sends every email through Postmark. Unset, mail is kept in the outbox (`/dev/outbox` under the dev server). See "Email" below.                                                                                                                                                    |
| `POSTMARK_ACCOUNT_TOKEN`  | Optional. Lets the Mailboxes settings show and check each support address's DKIM and Return-Path records. See "Email" below.                                                                                                                                                                |

## Tickets: what other areas call

- **A customer's new conversation** (inbound email, the help centre's contact form, a widget chat): `createCustomerConversation` in `domain/customer-conversations.ts`. It finds or adds the customer, numbers the ticket, adds the first message with its files, and runs the hooks (`conversation.created`, `customer.created` for a new customer, the "conversation created" rules, a live event: `chat_arrived` for a chat). Don't create customer tickets any other way.
- **A customer's message** (inbound email, the widget): `addCustomerMessage` in `domain/customer-messages.ts`. It reopens a closed ticket, ends a snooze early, runs the "customer replied" rules and notifies the assignee. Don't append customer messages any other way.
- **A new ticket's number:** `nextTicketNumber(workspaceId)` in `domain/conversations.ts`, worked out inside the INSERT so two new tickets can't share one.
- **Files on a message:** upload first (an `attachments` row with no `message_id`), then pass the ids; `findUploadedFiles` and `addThreadMessage` in `domain/thread.ts` link them.
- **Trash:** one entry per kind in `domain/trash-kinds.ts` (table, permission, what follows the record in and out). The daily cron (`0 3 * * *`) deletes for good what has been in Trash for 30 days.
- **Snooze:** setting `snoozedUntil` queues a `snooze.end` job (`domain/snooze.ts`); the job ignores itself if the ticket was snoozed again or woken early.

## Email

**Sending.** Everything goes through `email/send.ts`. With the secret `POSTMARK_SERVER_TOKEN` it goes out through Postmark's HTTP API; without it, it lands in the `outbox` table, which the dashboard shows at `/dev/outbox` under the dev server (the deployed build answers that route with a 404). Other areas call the hooks, which only queue a job, so no request waits on Postmark:

- `sendReplyEmail(env, db, workspaceId, ticketId, messageId)` after saving a reply. It sends only a `reply` on a ticket that goes by email (`replyGoesByEmail`): From is the author's name at the mailbox's support address, then the reply and its saved signature, `Message-ID`/`In-Reply-To`/`References`, a `Reply-To` of the mailbox's inbound address with the ticket's id as its +tag, and the attachments from R2. A reply whose author is `"automation"` or an automation rule's id comes from the workspace's name with `Auto-Submitted: auto-replied`: **automatic replies (out of hours) are saved as a reply and sent with `sendReplyEmail`**, so they thread like any other.
- `sendSystemEmail(env, { workspaceId, to, subject, text, html? })` for account email and notifications, from `SYSTEM_EMAIL_FROM`.

The `email.reply` and `email.system` jobs retry when Postmark can't be reached; a 422 (Postmark refused the email itself) is logged and not retried. Under the dev server the cron doesn't run by itself: `curl "http://localhost:<port>/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"` sends what's queued.

**Receiving.** Cloudflare Email Routing hands mail to `email()` in `index.ts` → `email/receive-email.ts` (postal-mime) → `domain/inbound-email.ts`. The mailbox is found by its inbound address (a `+tag` stripped), or by its support address when only one mailbox has it. A reply finds its ticket by `In-Reply-To`/`References` (`email_messages` keeps every Message-ID in and out), then by the reply address's `+tag`; otherwise a new conversation starts. A reply goes in through `addCustomerMessage`, a new conversation through `createCustomerConversation`. Quoted history and signatures are cut where it's reliable (`email/reply-text.ts`); the email as it arrived is kept in R2. Mail with `Auto-Submitted` (other than `no`), `Precedence: bulk/junk/auto_reply`, an empty envelope sender, our own address, or a Message-ID already seen is dropped without a bounce. Mail for an unknown address bounces. Try it locally (the local simulator wants the message's `To` header to match `to`, and a `+` written as `%2B`):

```bash
curl -X POST "http://localhost:<port>/cdn-cgi/handler/email?from=ava@example.com&to=support@inbound.lumenplugins.com" --data-binary @message.eml
```

**Mailboxes.** A new mailbox's inbound address is its support address's name on `INBOUND_EMAIL_DOMAIN` (`support@acme.com` → `support@inbound.acme.com`), with `-2`, `-3`… when taken. The Mailboxes page shows the Email Routing steps for that domain. A host that runs the inbound domain itself (the cloud's managed address) replaces this with `setInboundAddressPlan` from `extensions.ts` (imported as `elegantsupport/worker/extensions`): its `setup()` returns `{ domain, managed: true }`, which hides the steps, and `localPart()` names the address.

**Self-hosting set-up.**

1. `INBOUND_EMAIL_DOMAIN` in `wrangler.jsonc`: a domain (or subdomain) on Cloudflare. Turn on Email Routing for it and set its catch-all to "Send to a Worker" → this Worker.
2. `SYSTEM_EMAIL_FROM` in `wrangler.jsonc`: who password resets and invites come from.
3. At Postmark: a server, and a verified sender domain (DKIM and Return-Path) for each support address's domain and for `SYSTEM_EMAIL_FROM`'s. `wrangler secret put POSTMARK_SERVER_TOKEN` with the server's API token.
4. Optional: `wrangler secret put POSTMARK_ACCOUNT_TOKEN` with an account API token. The Mailboxes page then adds each support domain at Postmark and shows its DKIM and Return-Path records, with a button to check them.

**Files.** Uploads are multipart with one `file` field. `POST /api/attachments` (the composer's rules from `shared/attachments.ts`, again on the server) and `GET /api/attachments/:id` for signed-in members of the workspace, always as a download (`Content-Disposition: attachment`, `nosniff`, a sandboxing CSP). `POST /api/images` takes only a real PNG, JPEG, GIF or WebP (checked by its bytes, so no SVG) and returns a public, unguessable `/api/images/<workspace>/<name>` address for articles, logos and email.

## Realtime: what other areas call, and how it works

- **Something changed:** `publishLiveEvent(env, workspaceId, event)` after the change lands. `ticket_changed` refreshes the inbox; `records_changed` (`tags`, `savedReplies`, `trash`) refreshes that list.
- **Tell an agent:** `notifyAgent(env, db, workspaceId, { agentId, kind, ticketId, title, body })`. It applies the agent's preferences (`shared/notification-preferences.ts`): the bell (a `notifications` row), email through `sendSystemEmail`, and the live event that carries the desktop and sound flags. "Only when I'm Online" holds back desktop and sound while Away. An agent who isn't active gets nothing.
- **How it runs:** one `WorkspaceRealtime` Durable Object per workspace (`getByName(workspaceId)`). The browser never holds a WebSocket: `GET /api/live/events` opens one from the Worker to the object and relays it as Server-Sent Events (`realtime/event-stream.ts`). The object accepts it with the hibernation API (`ctx.acceptWebSocket`, tags per agent and per chat), so it leaves memory between events; the Worker's 25-second keep-alive (an SSE comment to the browser, a `ping` to the object) is answered by `setWebSocketAutoResponse` without waking it.
- **Replay:** the object numbers events in its own SQLite storage and keeps the newest 500. The browser's `Last-Event-ID` (or `?after=`) gets what it missed; older than that, a `resync` event makes the dashboard refetch everything. A `notification_created` event is stored for its agent only.
- **Presence** lives in the object's storage, never D1. It is kept only for agents with a dashboard connected, and cleared when their last stream closes; the dashboard reports again each time it connects.
- **Widget chat (public):** `POST /api/widget/chats` starts a chat with the embed key and returns a session token (only its SHA-256 is stored, `widget_chat_sessions`, 24 hours); every later call sends `Authorization: Bearer`. CORS is open on `/api/widget/*` only, and each call checks the page's Origin against the widget's allowed websites (or `www.` of one). Rate limits use Cloudflare's rate limiting binding: `WIDGET_CHAT_STARTS` (5 a minute per IP) and `WIDGET_CHAT_CALLS` (120 a minute per chat), best effort per location. `GET /api/widget/chat/events` streams `changed` and `agent_typing`, and shows the customer online while it is open.

## The AI teammate

Everything lives in `ai/`. Settings → AI teammate (`domain/ai-settings.ts`) holds the provider, the encrypted key, the model, the mode, "Answer from the knowledge base" and the handoff message. Default models are in `shared/ai.ts`, the one place to change them.

- **Providers** (`provider-anthropic.ts`, `provider-openai.ts`), with plain `fetch` (one request shape each, so no SDK): Anthropic's Messages API (`POST https://api.anthropic.com/v1/messages`, `anthropic-version: 2023-06-01`, `x-api-key`) and OpenAI's Responses API (`POST https://api.openai.com/v1/responses`, `Authorization: Bearer`, `store: false`). No thinking, effort or beta parameters are sent, so any model name the workspace enters takes the same request. Each call has a timeout (60 seconds for drafts and jobs, 30 for the widget).
- **Errors** (`errors.ts`): a missing key, a refused key or model, a busy provider, no answer in time, and an answer cut off or refused each have their own sentence ("Add your API key in Settings → AI teammate."). Logs carry the provider's status and error type only, never the key or the provider's message (which can quote part of the key).
- **The cloud seam:** every feature gets its model from `getAiModelSource()` in `extensions.ts`. The open app's source (`own-key.ts`) decrypts the workspace's key; a host calls `setAiModelSource({ modelFor })` to supply a managed model instead. Prompts, the confidence rule and the usage log stay the same.
- **Articles** (`knowledge.ts`): only the help centre's (published, not in Trash, in a public collection), so every answer is something the customer could read and every cited link opens. Keyword matching, like the help centre's search: up to three articles that share enough words with the question. Embeddings (Workers AI + Vectorize) are the step up if that misses too often.
- **Usage:** every call is a row in `ai_usage` (workspace, feature, provider, model, tokens in and out), whatever came of the answer. The cloud meters AI use from it.

The three features:

1. **Draft a reply** (`POST /api/tickets/:ticketId/ai-draft`, needs Work tickets; `draft-reply.ts`): from the conversation (customer messages and replies; internal notes stay out), the customer, and the matching articles. Returns `{ draft }`.
2. **The widget's AI answer** (`POST /api/widget/answers`, public; `widget-answer.ts`): `{ embedKey, question }` → `{ answer, sources }`, with `answer: null` for "I don't know". Origin checked like the chat, CORS from the `/widget/*` rule, `WIDGET_AI_ANSWERS` limits each IP address to 10 a minute. Only while the widget's AI answers and the AI teammate are on. No matching article means no call at all; a provider failure is "I don't know" too, so the customer can still write in.
3. **Reply on its own** (mode `resolve_simple`; `first-answer.ts`): `createCustomerConversation` calls the hook, which queues an `ai.first_answer` job; the provider is only ever called from the job. The confidence rule (`prompts.ts → confidentAnswer`): the model returns JSON with a confidence, and the AI teammate replies only when it says "high", the answer isn't empty, and it names at least one of the articles it was given and none it wasn't. Then it replies as the AI teammate with links to those articles (emailed from the workspace's name with `Auto-Submitted: auto-replied`), and the ticket goes to Pending, assigned to the AI teammate. Otherwise it hands off: the handoff message (when set), the ticket stays in Unassigned, and a note says why. It stays out of tickets someone has already assigned, answered or noted, live chats, and no-reply or bounce addresses (automatic mail never becomes a ticket). The outcome row in `ai_first_answers` is keyed by the ticket and lands in one batch with the messages, so a conversation is never answered twice.

## What isn't built yet

The HTTP client (`src/web/api/http/`) answers every `ApiClient` method the Worker doesn't serve with a 501, one file per area; replace a method's `notBuilt(…)` line when you build it.
