# The Worker

Hono on a Cloudflare Worker. It answers `/api/*`; everything else is the dashboard, served as static assets (`wrangler.jsonc` → `assets`, `not_found_handling: "single-page-application"`, so unknown paths get `index.html`). The contract is `src/shared/types.ts` plus the `ApiClient` interface in `src/web/api/client.ts`.

## Layout

```
index.ts            The open app's Worker: createWorker() and the Durable Object, nothing added.
create-worker.ts    The Hono app, the fetch / scheduled / email handlers, error answers.
host.ts             The import surface for a host ("elegantsupport/worker"). See "Hosting the Worker".
env.ts              AppEnv: the bindings (Env, generated into worker-configuration.d.ts) and the context variables.
db/schema.ts        Drizzle schema: one table per entity. migrations/*.sql creates the same tables, by hand.
db/client.ts        openDb(), the Db type, runTogether() for writes that must land together.
auth/               Passwords, session tokens and cookie, the sign-in limit, requireMember / requirePermission.
domain/<area>.ts    The rules, testable without HTTP. Takes (db, member, input, now); returns contract types.
routes/<area>.ts    HTTP only: validate the request, call the domain, return JSON.
lib/                errors.ts (RequestError), validation.ts (zod), ids.ts, time.ts.
jobs/               Background jobs: run-jobs.ts (the cron's loop), handlers.ts (one handler per kind).
email/              Email in (Email Routing → receive-email.ts) and out (send.ts: Postmark, or the dev outbox).
extensions.ts       The Worker's extension points, for a host like the cloud edition ("elegantsupport/worker/extensions").
realtime/           The per-workspace Durable Object (REALTIME) and the SSE relay. See "Realtime" below.
ai/                 The AI teammate: providers, prompts, its three features and the usage log. See "The AI teammate" below.
mcp/                The MCP server at /mcp and its OAuth sign-in. See "The MCP server" below.
help-centre/        The public help centre at /help: server-rendered Hono JSX pages, their stylesheet
                    (help-centre.css, built by Vite and linked with ?url) and strings (locales/helpCentreSite).
                    Its only scripts are public/help-centre/viewer.js, the article image viewer, and
                    public/help-centre/spam-check.js, Contact us's spam check (see "Cloudflare Turnstile").
```

## Conventions

**One route file and one domain module per area.** `routes/tickets.ts` + `domain/tickets.ts`. A route does three things: validate, call the domain, `context.json(result)`. No SQL in routes, no `Context` in domain modules. Mount a new route file in `index.ts` under `memberRoutes` (signed-in) or before it (public).

**Every query is scoped by workspace.** Domain functions take the `SignedInMember` from `context.var.member` (or its `workspace.id`) and filter on `workspace_id`. A record from another workspace is a 404, never a 403, so ids can't be probed. Ids that come in a request (an assignee, a tag) are checked against the workspace before they're stored. `tests/tickets.test.ts` → "workspace isolation" is the pattern to copy.

**Rows become contract types in one place per entity.** `domain/ticket-records.ts` turns ticket and message rows into `TicketSummary`, `Ticket` and `Message`; `domain/agents.ts` does `Agent`; `domain/workspace.ts` does `Workspace` and `Role`. Reuse these; never build the same type twice.

**Shared rules stay shared.** Logic the dashboard or the mock also needs lives in `src/shared/` (`inbox-views.ts`, `passwords.ts`, `trash.ts`, `attachments.ts`…). The Worker imports it; it doesn't copy it. Request input types the Worker validates live in `src/shared/types.ts` too: move them there from `web/api/client.ts` when you build their endpoint (as `TicketPatch` was).

**Errors.** Throw `RequestError(status, message)` (or `notFound("ticket")`, `forbidden()`) from the domain. `index.ts` answers `{ "message": "…" }` with that status, which the web's `ApiError(message, status)` reads. Write the message the way the mock does (`src/web/api/mock`): what happened and what to do. Anything else thrown is a 500 with a generic message. Known gap: messages are English only for now; the dashboard shows them as-is.

**Validation.** zod schemas next to the route, through `jsonBody(schema)` / `queryParams(schema)` (Hono's own validator). Add `satisfies z.ZodType<TheSharedType>` so the schema can't drift from the contract.

**Writes that belong together** go through `runTogether(db, statements)` (one D1 batch). D1 has no transactions for Workers. Helpers that add to a thread (`domain/thread.ts`, `domain/live-chat.ts`) return statements instead of running them, so the caller batches them with its own change.

**Long lists of ids.** D1 binds at most 100 parameters per query. A list of ids that can grow (References headers, a customer's tickets, tags, team members, notifications) never goes into one `inArray`: `selectByIds(ids, (chunk) => …)` runs the select once per 90 ids, and `chunkIds(ids)` gives one write statement per chunk for `runTogether`. Better still, join or use a subquery instead of carrying the list. Request schemas cap their lists as well (`lib/schemas.ts`).

**Times** are ISO strings in UTC from `isoTime(now)`; take `now: Date` as a parameter so tests can fix it. Never use SQLite's `CURRENT_TIMESTAMP` (it's a different format and sorts wrong against ISO strings).

**Permissions.** `requirePermission("workTickets")` on the route. One role per person; `hasPermission(member, permission)` reads the role's own list. Built-in and custom roles are rows in `roles`. The permissions the server knows live in `auth/permissions.ts`: the open app's (from `shared/roles.ts`), plus any an extension adds with `registerPermission({ permission, grantedTo })` after adding it to `RolePermissions` in `shared/types.ts`. `toRole` gives built-in roles their permissions from that registry and drops any stored permission nobody registered.

**Schema changes** are a new file `migrations/000N_<what>.sql` plus the same change in `db/schema.ts`. Never edit a migration that has run. Run `npm run db:migrate:local`; tests apply migrations by themselves.

**Tests** run in the Workers runtime (`@cloudflare/vitest-plugin`, the renamed `vitest-pool-workers`) against a local D1. Build data with `tests/support/world.ts` (fresh ids every time) and call the Worker with `callApi`. `npm test`.

**Account links** (invites, password resets, email-change confirmations) carry a 256-bit random token; D1 keeps only its SHA-256, like sessions. Their pages are public routes (`routes/account-links.ts`), mounted before the membership check. **No usable token is ever at rest:** the domain stores the link's row without a token and queues `sendAccountEmail` with the row's id; when the job sends the email it makes the token, stores its hash on the row and puts the token in the email (`domain/account-emails.ts`). So neither the jobs table nor a backup holds a working link. A job that runs again makes a new token (the earlier one stops working), and a link that was cancelled, replaced or used before its email went isn't sent. The rating email's job sends its email itself for the same reason. The outbox, which keeps sent mail with its links when no Postmark token is set (local development), keeps it for 7 days (`domain/pruning.ts`). A password-reset request answers 204 at once and does its work in `waitUntil`, so neither the answer nor its timing says whether the email has an account. A workspace sends at most 20 invites in any 24 hours, counted from `invites` (`domain/invites.ts`); the next answers 429, so the invite form can't mail a list of strangers.

**First-run setup.** While the database has no workspace, `POST /api/install` creates one (`domain/new-workspace.ts`: the built-in roles, the owner, one knowledge base category) and signs the owner in. Once a workspace exists it answers 409 for good.

## Auth

- **Passwords:** PBKDF2-SHA-256 with WebCrypto, 100,000 iterations (the Workers maximum), random salt, stored as one string with the iteration count so it can be raised. Rules for new passwords: `src/shared/passwords.ts`.
- **Sessions:** a 256-bit random token in an httpOnly, Secure, SameSite=Lax `__Host-es_session` cookie, 30 days. D1 keeps only the token's SHA-256. No pepper secret: the tokens can't be guessed, and a self-hosted install then needs no secret to deploy.
- **CSRF:** Hono's `csrf()` refuses form-style posts from other sites; JSON from another site needs a CORS preflight, which this API grants only to the widget's chat endpoints (token, never the cookie); the cookie is SameSite=Lax.
- **Sign-in limit:** 5 wrong passwords per email or 20 per IP address in 15 minutes (`auth/sign-in-limit.ts`). Each try is counted before its password is checked, by one `INSERT … SELECT … WHERE` under the limits (`countSignInTry`), so tries sent all at once can't slip past it; a right password forgets its try.
- **A new password** (a reset, or a change from the profile) signs the account out (everywhere on a reset; every other browser on a change) and, in the same batch, deletes the API keys the person made and the apps they connected over MCP, in every workspace they're in; then their OAuth grants are revoked, so the apps can't refresh either (`auth/app-access.ts`). A key acts as its maker and works without the password, so whoever knew the old one could otherwise keep a way in. The reset page and the profile say so.
- **Membership:** `requireMember` puts `{ agent, workspace, role }` on the context. An agent in Trash, or still invited, is signed out.
- **Help centre preview:** the help centre is often on another host than the dashboard (a host's subdomain or custom domain), where the session cookie never goes. So Settings → Help centre → Preview asks `POST /api/settings/help-centre/preview` (any member) for a link: the help centre's address with `?preview=<token>`, a 256-bit random token whose SHA-256 is in `help_centre_previews` with its workspace, for ten minutes (`domain/help-centre-preview.ts`). Opening it on any host that serves that workspace's help centre puts the token in an httpOnly `__Host-es_preview` cookie on that host, lasting as long as the token, and redirects to the same page without it (`help-centre/preview-cookie.ts`). So links, forms and canonical addresses never carry the token. While the help centre is off, that cookie shows it with the Preview banner, `noindex` and `Cache-Control: no-store`; an expired link, or another workspace's, gets "This preview link has expired". A hashed token rather than an HMAC-signed one: no secret to set, the same shape as sessions, and a link is bound to its workspace by its row. The hourly cron deletes expired ones.

Why this and not a hosted auth service: self-hosting must work from a Deploy to Cloudflare button with nothing else to sign up for, and ShipBench already runs this shape.

## The public REST API (API keys)

Scripts and other tools call the same `/api/*` routes as the dashboard, with an API key instead of the session cookie:

```bash
curl -H "Authorization: Bearer es_live_…" https://your-helpdesk.example.com/api/tickets?view=all
```

- **Keys** are `es_live_` plus 32 random hex characters, created in Settings → API and MCP. The full key is shown once; D1 keeps its SHA-256 (`api_keys.secret_hash`) and its first 12 characters as the `prefix` the list shows. Revoking deletes the row, so the key stops working straight away.
- **What a key may do:** it acts as the agent who created it, in that key's workspace, with that agent's role. Reads and writes follow the role's permissions exactly as in the dashboard (an Agent's key can work tickets but not change settings), and every query stays scoped to the key's workspace. A key stops working if its agent leaves or is moved to Trash, or the person's password is reset or changed (see "Auth"). There are no separate read or write scopes: the dashboard's contract has none.
- `requireMember` (`auth/middleware.ts`) accepts either; `context.var.signedInWith` says which. `requireSession` keeps a route dashboard-only: API keys can't list, create or revoke keys, so a leaked key can't mint a spare.
- `last_used_at` is written at most once a minute per key.
- The same keys work on the MCP server, for agents that run without a person to sign in (see "The MCP server").
- **CSRF:** the CSRF check is skipped for requests with a Bearer key: another site can't send an `Authorization` header without a CORS preflight, which this API never grants, and a key request rides no cookie.

## The MCP server

`/mcp` on this same Worker, so AI agents (Claude, ChatGPT, Codex, or your own) work the same queue through the same domain functions as the dashboard and the REST API. Streamable HTTP without sessions: every request is one POST with one JSON answer (`mcp/protocol.ts`, adapted from ShipBench's). It serves the 2026-07-28 protocol and 2025-11-25 (`initialize`) on the same endpoint, and offers tools only.

**Tools** (`mcp/tools/`): `list_conversations`, `search_conversations`, `get_conversation`, `add_message` (reply or note), `update_conversation` (status, assignee, tags), `search_knowledge_base`, `get_article`, `save_draft_article`, `find_customer`, and `get_workspace_reference` (the ids the others take). Each tool's input is a zod schema (shared with its REST route in `lib/schemas.ts`), which checks the arguments and becomes the JSON Schema the agent sees. Each declares the permission its REST route needs: `tools/list` shows only what the caller's role allows, and a call is checked again. A host's member guards (see "Hosting the Worker") check every call as well, as a write unless the tool only reads. A refusal (no permission, a record in another workspace, bad arguments) comes back as a tool result with `isError`, so the agent reads why; an unknown tool is a JSON-RPC error. `get_conversation` reads without marking the conversation read for people. `save_draft_article` only writes drafts and won't touch a published article; publishing stays with a person.

**Two ways in.** Whichever is used, the caller acts as one agent, in that agent's workspace, with that agent's role, read from D1 on every call.

1. **OAuth 2.1 sign-in**, for apps a person connects. Cloudflare's `@cloudflare/workers-oauth-provider` (`mcp/oauth.ts`), in its two roles. The authorization server answers `/.well-known/oauth-authorization-server`, dynamic client registration (`/oauth/register`), Client ID Metadata Documents (claude.ai uses one; that's why `wrangler.jsonc` sets `global_fetch_strictly_public`), `/oauth/token` and revocation. The resource server is `/mcp`: it publishes `/.well-known/oauth-protected-resource/mcp`, and a request without a token gets the 401 whose `WWW-Authenticate` points the app at the sign-in. `/oauth/authorize` checks the app's request and sends the browser to the dashboard's `/connect` page (`screens/auth/connect-app.tsx`): the agent signs in if they need to (sign-in returns them there), sees the app's name and whether it is verified, where access goes (with a warning for an app on their computer) and which workspace, and clicks Allow or Cancel. The page's calls (`GET /api/mcp/consent`, `POST /api/mcp/consent/allow|deny`, `mcp/consent.ts`) use the library's consent helpers: the request stays on the server, the page holds a one-use handle for ten minutes, and a `__Host-` cookie binds it to that browser. `public/_headers` keeps `/connect` out of frames. Access tokens last 15 minutes; refresh tokens rotate. A grant carries no OAuth scopes, like an API key: the role decides.
2. **An API key** (`Authorization: Bearer es_live_…`), for headless agents: the same keys as the REST API. Point the agent at `https://your-helpdesk.example.com/mcp` with that header.

**Connected apps.** Each Allow is one row in `mcp_connections`; the grant names it, and every call reads it (`auth/mcp-connection-auth.ts`), so disconnecting in Settings → API and MCP (`DELETE /api/mcp/connections/:id`) refuses the app at once and revokes its grant and tokens. So does the agent leaving or going to Trash, or their password being reset or changed. Connecting the same app again replaces its earlier connection. People who can manage settings see and disconnect everyone's; anyone else, only their own. Connecting, listing and disconnecting need a dashboard session: an API key can't.

**Where the sign-in keeps its records: D1, not KV.** The library stores apps, consent pages in progress, grants and hashed tokens through Cloudflare KV's API (`env.OAUTH_KV`). `mcp/oauth-store.ts` answers the four calls it makes (get, put with an expiry and metadata, delete, list by prefix) from the `oauth_records` table, so a self-hosted install still has one database: nothing more to create, back up or export. D1 also shows a revocation everywhere at once, where KV can take up to a minute. The hourly cron deletes expired records. It relies on KV's public API, not the library's internals; if a future version of the library calls more of it, the store needs that call too.

**`APP_URL`** is the issuer, and the MCP address is `APP_URL` + `/mcp` (what Settings → API and MCP shows). Set it to the address people use, over https; tokens are issued for that address only. Under the dev server put `APP_URL=http://localhost:<port>` (or `http://[::1]:<port>`) in `.dev.vars`: the library accepts http only for loopback addresses.

## Background jobs

Rows in `jobs`, worked through by the once-a-minute cron (`jobs/run-jobs.ts`). A handler (`jobs/handlers.ts`, one per `kind`) must be safe to run twice.

- **Claiming** is one `UPDATE … WHERE id IN (SELECT …) RETURNING` statement that marks up to 25 due jobs `running`, at most 10 of any one workspace's (so one workspace's backlog can't hold up the others), and stamps them with the cron run's own id (`claimed_by`) and a 10-minute lease. D1 runs a database's writes one at a time, so a single statement is atomic: cron runs that overlap never claim the same job. D1 has no row locks or transactions for Workers; this needs neither.
- **Starting** a job checks the claim again and renews its lease in one statement; a job whose lease ran out while it waited in the run (another run may hold it by now) is skipped. A run starts nothing after 5 minutes and hands the jobs it didn't start back, untried, so no job waits in a run longer than its lease.
- **Finishing** checks `claimed_by`, so only the run holding the claim can mark the job done. A run that dies leaves the job `running`; when its lease ends the next run claims it again.
- **Retries** wait 1, 5, 30, 120 and 480 minutes. After the 6th failed try the job is `dead`: never run again, kept with `last_error`. `isLastAttempt(job)` tells a handler it is on its last try.

**Hourly sweeps** run on the second cron (`0 * * * *`), which `scheduled()` in `create-worker.ts` tells apart by `controller.cron`. Auto-close finds the tickets left in Pending in every workspace that has it on (up to 100 a workspace each hour) and queues an `autoClose.close` job for each; the job closes the ticket if it is still stale then. Saving the setting closes nothing itself: the backlog goes on the next sweeps. The Trash purge deletes for good up to 100 records a run (see "Trash" below). The others delete the MCP sign-in's expired records and expired help centre preview links. A sweep that fails is logged and the cron goes on to the next; inside a sweep, one workspace (or one Trash record) failing doesn't stop the rest. Every sweep is bounded because D1 allows 1,000 queries per Worker invocation on Workers Paid (50 on Free).

**Daily sweeps** run on the third cron (`0 3 * * *`): uploads no message took within a day are deleted (`domain/files.ts`), and `domain/pruning.ts`, the one place rows are pruned, deletes rows that have done their job: expired sessions, password resets, email-change links, widget chat sessions and rating links; sign-in failures after a day; done jobs and outbox mail after 7 days; dead jobs after 30 days, kept that long for a look at their last error; read notifications after 90 days (unread ones stay). The retention periods are named constants at the top of that file. Each table loses at most 10,000 rows a day, in deletes of 1,000. A queued account email names its link's row rather than carrying the token (see "Account links"), so a done job holds nothing that opens an account and doesn't need to go within the day; the outbox keeps mail only while no Postmark token is set, which is local development.

## Automations

`runAutomations` (`hooks/automations.ts`) runs `domain/automation-engine.ts`, with the mock's rules: the out-of-hours reply first (email and widget-form conversations only), then the enabled rules top to bottom, each seeing what the rules above it did. A rule changes the ticket through `changeTicket` with a `TicketChanger` whose `byRule` is true, so its change has an agent's consequences (rating email on close, webhooks, the assignee's notification, live updates) except one: it never sets off more rules. Saved replies and the out-of-hours reply are thread replies signed with the workspace's name, sent through `sendReplyEmail`. A failing run is logged and never fails the change that set it off. Round-robin turns per team live in `automation_round_robin`.

## Satisfaction ratings

A rating is a `rated` event in the ticket's thread (`domain/satisfaction.ts`), so the thread, the customer's page and the cloud's CSAT report read the same rows. `askForRating` queues a `satisfaction.ask` job for the workspace's delay; when it runs and the ticket is still closed, unrated and not in Trash, it makes the link and sends the email itself with `deliverSystemEmail` (`domain/rating-email.ts` writes it), so the link never waits in a queued job.

- **Links:** each email holds a random 256-bit token; `rating_requests` keeps its SHA-256 for 30 days, like sessions and password resets. No signing secret to set: a random token stored as a hash can't be forged either, and it can be expired or replaced. The row's id is the job's, so a job that runs twice replaces its link.
- **Pages** (`routes/rating-pages.ts`, public, at `/api/rate/<token>`): GET shows the choice; only the form's POST records it, so mail systems' link checkers, which open every link, can't rate. In a browser a nonce'd script submits the clicked score straight away, so it is still one click. Then an optional comment. The pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, since the token is in the address.
- After a rating: `ticket_changed`, the `conversation.rated` webhook, and for Bad a `rating_bad` notification to the assignee. The email's page and the widget both record through `recordRating`.
- **Once per conversation:** the unique index `messages_one_rating` (migration 0017) takes one `rated` event per ticket, and `addRatingEvent` inserts with `ON CONFLICT DO NOTHING`, so two submits at the same moment record one rating; the second gets "already rated" and sets nothing else off.
- **`APP_URL`** (a var in `wrangler.jsonc`) is the dashboard's public address. Every link that leaves the install starts there (`appOrigin(env)` in `lib/app-url.ts`): account and rating emails, the help centre's address, uploaded images, the AI teammate's article links, and the MCP server (see "The MCP server"). Never the request's own host, which can be any hostname that reaches the Worker (a `workers.dev` address, a help centre's custom domain), so a request sent to another hostname can't make a reset or invite link point there. Set it to your own address when you deploy.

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

## Data export

Settings → Export data, for people with the Export data permission (Owner and Admin; a custom role when it is picked): a ZIP of JSON files with everything the workspace holds, so a team can leave with its data. The archive's layout and its README.txt are in `shared/data-export.ts`; every record in it is the contract type the API returns, read through the same domain functions (`domain/data-export-parts.ts`). Records in Trash are left out, as the lists leave them out.

- `GET /api/exports`: the workspace's exports, newest first (`DataExport`), until each expires.
- `POST /api/exports`: starts one (201). A second while one runs is a 409.
- `GET /api/exports/:exportId/download`: the finished archive, as `application/zip` with `Content-Disposition: attachment`. Anything else (still running, failed, expired, another workspace's) is a 404.

API keys work on all three, as on every route.

- **How it's built:** starting writes the row and its `dataExport.build` job in one batch. The job (`domain/data-export-job.ts`) writes the archive one file at a time: it reads a file's records a page of 50 at a time, compresses the file into its ZIP entry (`shared/zip.ts`, deflate through `CompressionStream`) and puts the entry in R2 as a piece, then saves the cursor and the list of entries. After 15 seconds or 4 files it queues itself again for the next minute. Conversations, customers and articles are numbered files of at most 1,000 records, and a file ends early at 8 million characters of JSON, so a run holds one file of bounded size and a few hundred D1 queries. Once every part is written, the pieces stream R2 to R2, in order and followed by the central directory, into one object through a `FixedLengthStream`, so the archive never sits in memory; then the pieces are deleted. A run that fails is retried by the jobs runner; on its last try the export is marked failed and its files deleted.
- **Size:** no ZIP64, so an archive over 4 GB fails with a message saying so. Attachments aren't in it (each message lists its files' ids, names, types and sizes, and README.txt says how to fetch them with `GET /api/attachments/:id`): a workspace's files can be many gigabytes, which would push most archives past what one Worker run can copy and one ZIP can hold.
- **Keeping:** an archive can be downloaded for 7 days after it finished (`DATA_EXPORT_KEEP_DAYS`); a failed export's record stays as long, with its error. The hourly sweep deletes both, files first, and fails an export whose job died without telling it.
- **Read-only workspaces:** `POST /api/exports` changes none of the workspace's records, so the member guards are told it is a read (`isWriteRequest` in `auth/member-guards.ts`). A host's read-only workspace can still export and download.

## Seams for the next pieces

**Cross-area hooks** (`hooks/`): one file per owning area. The owner fills in the bodies; every other area only calls them.

| File                   | Functions                                               | Owner       |
| ---------------------- | ------------------------------------------------------- | ----------- |
| `hooks/realtime.ts`    | `publishLiveEvent`, `notifyAgent`                       | realtime    |
| `hooks/automations.ts` | `runAutomations`, `emitWebhookEvent`, `askForRating`    | automations |
| `hooks/email.ts`       | `sendReplyEmail`, `sendSystemEmail`, `sendAccountEmail` | email       |
| `hooks/ai.ts`          | `answerNewConversation`                                 | AI teammate |

| Piece                                       | Where it plugs in                                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Realtime (live events, presence, live chat) | Built: see "Realtime" below.                                                                                                                                             |
| Email                                       | Built: see "Email" below.                                                                                                                                                |
| Background jobs                             | Add a handler to `jobs/handlers.ts`; queue work with `enqueueJob(db, workspaceId, kind, payload, runAt)`. The cron (`* * * * *`) runs `runDueJobs`.                      |
| Satisfaction ratings, automation rules      | Already called: `domain/ticket-effects.ts` runs the hooks after every ticket change (rating on close, "status changed" rules, webhooks). Fill in the hook bodies.        |
| Files (attachments, images)                 | Built: `domain/files.ts`, keys in `lib/storage-keys.ts`. The seed copies `public/demo-files` into the local bucket.                                                      |
| Workspace settings                          | `workspace_settings`: one JSON row per kind (`helpCentre`, `widget`, `ai`, `satisfaction`, `businessHours`, `autoClose`), read and written by that area's domain module. |
| Secrets (outbound email key, …)             | `wrangler secret put NAME`; declare it in `secrets.d.ts` and document it below and in `.dev.vars.example`. See "Secrets".                                                |

## Secrets

Local development reads them from `.dev.vars` (copy `.dev.vars.example`), every key in it, the optional ones too; production sets each with `npx wrangler secret put NAME`. The tests set their own in `vitest.config.ts`, and pin the optional ones off so a developer's `.dev.vars` can't reach them.

- **Declared once, by hand,** in `secrets.d.ts`: a required secret as `string`, an optional one as `string | undefined`. A new secret goes there, in the table below and in `.dev.vars.example` (commented out when it's optional).
- **No `secrets` list in `wrangler.jsonc`.** With one, the dev server would read only the listed names from `.dev.vars`, and Wrangler has no list of optional secrets. So nothing checks at deploy that the required one is set; the code checks when it's used instead: without `SETTINGS_ENCRYPTION_KEY`, `lib/secret-box.ts` logs what's missing and the request fails, and nothing is stored unencrypted.
- **`npm run cf:typegen`** passes `--env-file=/dev/null`, so `wrangler types` reads no `.dev.vars` and `worker-configuration.d.ts` comes out the same on every machine and in CI. Plain `wrangler types` would add whatever your `.dev.vars` holds, and clash with `secrets.d.ts`.
- **The Deploy to Cloudflare button** asks for the secrets `.dev.vars.example` sets (`SETTINGS_ENCRYPTION_KEY`), with the description under `cloudflare.bindings` in `package.json`. The commented-out optional ones can be added later with `wrangler secret put`.

| Secret                      | What it's for                                                                                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SETTINGS_ENCRYPTION_KEY`   | 32 random bytes, base64 (`openssl rand -base64 32`). `lib/secret-box.ts` encrypts the secrets D1 keeps with it, like the AI teammate's provider key: AES-256-GCM, a fresh IV per value, bound to its workspace and field as additional data. Changing it makes every stored key unreadable. |
| `POSTMARK_SERVER_TOKEN`     | Optional. Sends every email through Postmark. Unset, mail is kept in the outbox for 7 days (`/dev/outbox` under the dev server). See "Email" below.                                                                                                                                         |
| `POSTMARK_WEBHOOK_PASSWORD` | Optional. The password in Postmark's bounce and spam complaint webhook URL, so replies that bounce show "Not delivered". Unset, that endpoint is off. See "Email" below.                                                                                                                    |
| `POSTMARK_ACCOUNT_TOKEN`    | Optional. Lets the Mailboxes settings show and check each support address's DKIM and Return-Path records. See "Email" below.                                                                                                                                                                |
| `TURNSTILE_SECRET_KEY`      | Optional. Cloudflare Turnstile's secret key, with the var `TURNSTILE_SITE_KEY` in `wrangler.jsonc`. Without both, Turnstile is off. See "Cloudflare Turnstile" below.                                                                                                                       |

## Tickets: what other areas call

- **A customer's new conversation** (inbound email, the help centre's contact form, a widget chat): `createCustomerConversation` in `domain/customer-conversations.ts`. It finds or adds the customer, numbers the ticket, adds the first message with its files, and runs the hooks (`conversation.created`, `customer.created` for a new customer, the "conversation created" rules, a live event: `chat_arrived` for a chat). Don't create customer tickets any other way.
- **A customer's message** (inbound email, the widget): `addCustomerMessage` in `domain/customer-messages.ts`. It reopens a closed ticket, ends a snooze early, runs the "customer replied" rules and notifies the assignee. Don't append customer messages any other way. An email in the thread from another address than the customer's (someone else on it, or a forged From) stays in the ticket under its sender's name, with the address as `Message.sentBy` (`messages.sender_email`), and the thread shows "Sent by <address>".
- **A conversation copied from another helpdesk** (the cloud's importers): `importConversation` in `domain/imported-conversations.ts`. One batch with the customer, ticket, messages, files and tags at their own times, and no hooks at all. A reply whose author isn't one of the workspace's people has the author id `"import"`.
- **A new ticket's number:** each workspace counts them (`workspaces.last_ticket_number`), so a number is never given twice, even after its ticket is deleted for good. Put `takeTicketNumber(db, workspaceId)` in the ticket's batch before its INSERT, and give the INSERT `number: takenTicketNumber(workspaceId)` (`domain/conversations.ts`); one batch, so two new tickets can't share a number.
- **Files on a message:** upload first (an `attachments` row with no `message_id`), then pass the ids; `findUploadedFiles` and `addThreadMessage` in `domain/thread.ts` link them. An upload no message took within a day is deleted, file and row, by the daily cron (`0 3 * * *`, `deleteUnsentUploads` in `domain/files.ts`). Deleting a ticket or customer for good removes its attachments and its inbound emails' originals (`.eml`) from R2 too (`deleteStoredFiles`, in calls of up to R2's 1,000 keys).
- **Trash:** one entry per kind in `domain/trash-kinds.ts` (table, permission, what follows the record in and out). The hourly cron deletes for good what has been in Trash for 30 days, the oldest first, up to 100 records a run. "Restore all" (`POST /api/trash/:kind/restore-all`) restores up to 50 records a call and answers `{ remaining }`; the dashboard calls again until it is 0.
- **Bulk changes** (`POST /api/tickets/bulk`, `domain/bulk.ts`) take at most `MAX_BULK_TICKETS_PER_REQUEST` (25, `shared/bulk.ts`) tickets a request, since each ticket's change runs a dozen or more queries; the dashboard's client sends a bigger selection in several requests and puts their results together.
- **Lists and counts** (`listTickets`, `getInboxCounts`, `listTicketsPage` in `domain/tickets.ts`) filter, order and count in SQL: `inView` and `orderOfView` are `shared/inbox-views.ts`'s rules written as SQL, so a list or the counts never load the whole inbox. Change a view's rule in both places; `tests/inbox-views-sql.test.ts` checks them against each other over every mix of status, assignee, snooze and chat. The MCP server's lists are `listTicketsPage`, a SQL `LIMIT` with the view's total. The dashboard's list still loads the whole view (no paging yet).
- **Status:** write a ticket's status with `statusColumns(status, now)` (`domain/ticket-status.ts`), which also sets `closed_at` (when it last closed; null while open or pending). Reports read resolution times from it.
- **Snooze:** setting `snoozedUntil` queues a `snooze.end` job (`domain/snooze.ts`); the job ignores itself if the ticket was snoozed again or woken early.

## Email

**Sending.** Everything goes through `email/send.ts`. With the secret `POSTMARK_SERVER_TOKEN` it goes out through Postmark's HTTP API; without it, it lands in the `outbox` table, which the dashboard shows at `/dev/outbox` under the dev server (the deployed build answers that route with a 404). Other areas call the hooks, which only queue a job, so no request waits on Postmark:

- `sendReplyEmail(env, db, workspaceId, ticketId, messageId)` after saving a reply. It sends only a `reply` on a ticket that goes by email (`replyGoesByEmail`): From is the author's name at the mailbox's support address (at `SYSTEM_EMAIL_FROM`'s address while the support address isn't confirmed, see "Mailboxes"), then the reply and its saved signature, `Message-ID`/`In-Reply-To`/`References`, a `Reply-To` of the mailbox's inbound address with the ticket's id as its +tag, and the attachments from R2. A reply whose author is `"automation"` or an automation rule's id comes from the workspace's name with `Auto-Submitted: auto-replied`: **automatic replies (out of hours) are saved as a reply and sent with `sendReplyEmail`**, so they thread like any other.
- `sendSystemEmail(env, { workspaceId, to, subject, text, html? })` for notifications and other email without a link's token in it, from `SYSTEM_EMAIL_FROM`. The queued job keeps the email as it is.
- `sendAccountEmail(env, accountEmail)` for an email whose link opens an account page (invite, password reset, email-change confirmation). The job names the link's row and makes the token as it sends (see "Account links" above).

The `email.reply`, `email.system` and `email.account` jobs retry when Postmark can't be reached; a 422 (Postmark refused the email itself) is logged and not retried. Under the dev server the cron doesn't run by itself: `curl "http://localhost:<port>/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"` sends what's queued.

**Delivery.** A reply keeps whether it reached the customer (`messages.delivery_status`, `domain/email-delivery.ts`; `Message.delivery` in the contract): `sent` once Postmark (or the outbox) took it, with Postmark's MessageID; `failed` when Postmark refused it, its job's last try failed, or Postmark's webhook reported a hard bounce or a spam complaint, with the reason in Postmark's words. The thread shows a failed reply as "Not delivered" with that reason. The webhook is `POST /api/email/postmark-events` (`routes/postmark-events.ts`): Postmark doesn't sign webhooks, so it sends HTTP Basic auth from the URL, user `postmark` and the secret `POSTMARK_WEBHOOK_PASSWORD`; without the secret it answers 404. Bounce types that mark a reply failed: HardBounce, BadEmailAddress, SpamComplaint, ManuallyDeactivated, Blocked and DMARCPolicy; soft bounces, auto-responders and the rest are ignored, as are events for email that isn't a reply.

**Receiving.** Cloudflare Email Routing hands mail to `email()` in `index.ts` → `email/receive-email.ts` (postal-mime) → `domain/inbound-email.ts`. The mailbox is found by its inbound address (a `+tag` stripped), or by its support address once a mailbox has confirmed it (one at most can). A reply finds its ticket by `In-Reply-To`/`References` (`email_messages` keeps every Message-ID in and out), then by the reply address's `+tag`; otherwise a new conversation starts. A reply goes in through `addCustomerMessage`, a new conversation through `createCustomerConversation`. Quoted history and signatures are cut where it's reliable (`email/reply-text.ts`); the email as it arrived is kept in R2. Mail with `Auto-Submitted` (other than `no`), `Precedence: bulk/junk/auto_reply`, an empty envelope sender, our own address, or a Message-ID already seen is dropped without a bounce. Mail for an unknown address bounces. Try it locally (the local simulator wants the message's `To` header to match `to`, and a `+` written as `%2B`):

```bash
curl -X POST "http://localhost:<port>/cdn-cgi/handler/email?from=ava@example.com&to=support@inbound.lumenplugins.com" --data-binary @message.eml
```

**Mailboxes.** Every workspace sends through the install's one Postmark server, so a support address is confirmed before replies go out from it: adding a mailbox emails a link to the support address (`sendAccountEmail`, so its token is made as it goes, like the account links), and opening it (`/confirm-mailbox/<token>` → `POST /api/account/mailbox-confirmation/:token`, signed out) sets `mailboxes.support_address_confirmed`. The link works for 24 hours; Settings → Mailboxes shows "Waiting for confirmation" with Resend (`POST /api/mailboxes/:id/confirmation`, once a minute at most). Until then replies go out from `SYSTEM_EMAIL_FROM`'s address with the author's name and the mailbox's Reply-To, so conversations keep working. A confirmed address belongs to one workspace at most across the install (a unique index on `lower(support_address)` where confirmed): another workspace can't add it, and an older link for it is refused. Mailboxes from before this start unconfirmed. A new mailbox's inbound address is its support address's name on `INBOUND_EMAIL_DOMAIN` (`support@acme.com` → `support@inbound.acme.com`), with `-2`, `-3`… when taken. The Mailboxes page shows the Email Routing steps for that domain. A host that runs the inbound domain itself (the cloud's managed address) replaces this with `setInboundAddressPlan` from `extensions.ts` (imported as `elegantsupport/worker/extensions`): its `setup()` returns `{ domain, managed: true }`, which hides the steps, and `localPart(workspace, supportAddress, attempt)` names the address. `attempt` goes up while the name it gave is taken, so a plan can number its names (the open app's) or make a fresh one each time (a random code).

**Self-hosting set-up.**

1. `INBOUND_EMAIL_DOMAIN` in `wrangler.jsonc`: a domain (or subdomain) on Cloudflare. Turn on Email Routing for it and set its catch-all to "Send to a Worker" → this Worker.
2. `SYSTEM_EMAIL_FROM` in `wrangler.jsonc`: who password resets and invites come from.
3. At Postmark: a server, and a verified sender domain (DKIM and Return-Path) for each support address's domain and for `SYSTEM_EMAIL_FROM`'s. `wrangler secret put POSTMARK_SERVER_TOKEN` with the server's API token.
4. Optional: `wrangler secret put POSTMARK_ACCOUNT_TOKEN` with an account API token. The Mailboxes page then adds each support domain at Postmark and shows its DKIM and Return-Path records, with a button to check them.
5. Optional, so bounced replies show "Not delivered": `wrangler secret put POSTMARK_WEBHOOK_PASSWORD` with a long random string (`openssl rand -hex 24`). Then at Postmark: select your server and the message stream replies go out on (`outbound`, the one `email/send.ts` names), open its Webhooks tab and add a webhook with the URL `https://postmark:<that password>@<your helpdesk>/api/email/postmark-events`, with the Bounce and Spam Complaint types turned on.

**Files.** Uploads are multipart with one `file` field. `POST /api/attachments` (the composer's rules from `shared/attachments.ts`, again on the server) and `GET /api/attachments/:id` for signed-in members of the workspace, always as a download (`Content-Disposition: attachment`, `nosniff`, a sandboxing CSP). `POST /api/images` takes only a real PNG, JPEG, GIF or WebP (checked by its bytes, so no SVG) and returns a public, unguessable `/api/images/<workspace>/<name>` address for articles, logos and email.

## Realtime: what other areas call, and how it works

- **Something changed:** `publishLiveEvent(env, workspaceId, event)` after the change lands. `ticket_changed` refreshes the inbox; `records_changed` (`tags`, `savedReplies`, `trash`) refreshes that list.
- **Tell an agent:** `notifyAgent(env, db, workspaceId, { agentId, kind, ticketId, title, body })`. It applies the agent's preferences (`shared/notification-preferences.ts`): the bell (a `notifications` row), email through `sendSystemEmail`, and the live event that carries the desktop and sound flags. "Only when I'm Online" holds back desktop and sound while Away. An agent who isn't active gets nothing.
- **How it runs:** one `WorkspaceRealtime` Durable Object per workspace (`getByName(workspaceId)`). The browser never holds a WebSocket: `GET /api/live/events` opens one from the Worker to the object and relays it as Server-Sent Events (`realtime/event-stream.ts`). The object accepts it with the hibernation API (`ctx.acceptWebSocket`, tags per agent and per chat), so it leaves memory between events; the Worker's 25-second keep-alive (an SSE comment to the browser, a `ping` to the object) is answered by `setWebSocketAutoResponse` without waking it.
- **Replay:** the object numbers events in its own SQLite storage and keeps the newest 500. The browser's `Last-Event-ID` (or `?after=`) gets what it missed; older than that, a `resync` event makes the dashboard refetch everything. A `notification_created` event is stored for its agent only.
- **Presence** lives in the object's storage, never D1. It is kept only for agents with a dashboard connected, and cleared when their last stream closes; the dashboard reports again each time it connects.
- **Widget chat (public):** `POST /api/widget/chats` starts a chat with the embed key and returns a session token (only its SHA-256 is stored, `widget_chat_sessions`, 24 hours); every later call sends `Authorization: Bearer`. CORS is open on `/api/widget/*` only, and each call checks the page's Origin against the widget's allowed websites (or `www.` of one). Rate limits use Cloudflare's rate limiting binding: `WIDGET_CHAT_STARTS` (5 a minute per IP) and `WIDGET_CHAT_CALLS` (120 a minute per chat), best effort per location. `GET /api/widget/chat/events` streams `changed` and `agent_typing`, and shows the customer online while it is open.

## The website widget's public API (widget.js)

`widget.js` (built from `src/web/widget/embed`, served as a static asset) calls these with its embed key, from the customer's site. CORS is open on `/api/widget/*` only (`create-worker.ts`), and every call checks the page's Origin against the widget's allowed websites (or `www.` of one); the helpdesk's own pages are always allowed. A widget that's turned off answers 409, an unknown key 404.

- `GET /api/widget/config?key=` (`domain/widget-site.ts`): the brand, the settings customers see (never the allowed sites), the widget's strings in the workspace's language, the rating question (null while ratings are off), whether anyone who answers chats is online, and when the team opens again while it's outside business hours.
- `GET /api/widget/articles?key=&q=` and `GET /api/widget/articles/:id?key=`: suggestions and articles from the help centre's public articles only (`loadPublicHelpCentre`), matched with the preview's rules (`matchArticles` in `shared/widget.ts`). Opening one counts a view.
- `POST /api/widget/conversations`: the contact form, checked with `contactFormProblems` (`shared/widget.ts`, as the widget and the help centre's Contact us page check it), then Turnstile's token while spam protection is on (see "Cloudflare Turnstile"), then `receiveContactForm`, so it's a conversation on the widget channel like the help centre's. A filled-in honeypot field (`website`) gets a 204 and is dropped. Rate limited per IP address with `WIDGET_CONTACT_SENDS` (5 a minute), a limit the help centre's Contact us (`POST /help/contact`) shares: `contactSendAllowed` in `domain/contact-form.ts`. There a sixth message in a minute gets the form back with a 429 and "That's a lot of messages at once".
- `GET /api/widget/turnstile-frame?key=&origin=`: the spam check's frame, for the widget and the help centre's Contact us (see "Cloudflare Turnstile").
- The live chat: see "Widget chat" below.
- `GET /api/settings/widget` adds `scriptUrl`, APP_URL's `/widget.js`, for the install snippet.

## Cloudflare Turnstile

The public forms ask for a Turnstile token while spam protection is on: the widget's contact form (`POST /api/widget/conversations`), starting a widget chat (`POST /api/widget/chats`) and the help centre's Contact us (`POST /help/contact`). The honeypot field and the rate limits stay as well. Spam protection is on when the install has both keys **and** the workspace's widget has "Spam protection" on (Settings → Website widget); the help centre's Contact us follows the widget's setting, as it follows its fields. Without the keys nothing is checked, and the widget's config says `spamProtection: false`, so the widget shows neither the check nor the "Protected from spam" line.

- **Checking a token:** `verifyTurnstile(env, token, ip)` in `lib/turnstile.ts` posts the secret, the token and the visitor's IP address to Siteverify (`https://challenges.cloudflare.com/turnstile/v0/siteverify`) with a 10-second timeout. A missing, refused or spent token, and no answer in time, are all a no, and the form answers 403 "We couldn't confirm you're human. Try again." in the workspace's language: it fails closed, so a Siteverify outage holds forms back rather than letting bots through. The token is checked after the fields, so a form with a mistake in it doesn't spend it (a token works once and for 300 seconds). Hostname and action aren't compared: the site key only works on the hostnames it lists, and Cloudflare's test keys answer with a hostname of their own.
- **Both forms show Turnstile through one frame on the install's own address.** The widget runs on customers' sites, on any domain, and a host can serve the help centre on a customer's own domain (`setHelpCentreHosting`), while a site key only works on the hostnames it lists (10 per widget on the Free plan, 200 on Enterprise; a hostname covers its subdomains, and there are no wildcards). So neither renders Turnstile itself: each puts a frame from this install in its form, `GET /api/widget/turnstile-frame?key=<embed key>&origin=<the page's origin>` (`routes/turnstile-frame.ts`), and the site key only needs the install's own hostname (`APP_URL`'s). `shared/widget.ts`'s `turnstileFrameUrl` builds that address for both.
- **Which pages the frame answers for** (`getTurnstileFrame` in `domain/widget-site.ts`): the workspace's help centre, at the origin of `helpCentreAddress` (the address `setHelpCentreHosting` gives it, so a host's custom domain is covered as soon as it is the help centre's address); one of the widget's allowed websites; and the install's own pages. Anything else gets a 403. It answers whether or not the widget is turned on, since Contact us follows the widget's spam protection either way, and 404s while spam protection is off. Its `Content-Security-Policy: frame-ancestors` names just that page's origin and the install's (once, when they are the same), so the browser refuses it anywhere else, and it posts each token with `postMessage` to that origin only.
- **The widget** (`web/widget/turnstile-check.tsx`) takes messages only from that frame's window at the install's origin. After a failed send it loads a fresh frame, since the token was spent.
- **The help centre's Contact us** (`help-centre/contact-page.tsx`) always uses the frame, on the install's own address too, so there is one path. The page renders an empty frame with its address for the page's own origin, and `public/help-centre/spam-check.js` starts listening, then loads it, and puts each token from that frame's window at the install's origin in the form's hidden `cf-turnstile-response` field (an expired or failed check empties it). Every send is a full page load, so a refused send comes back with a fresh frame. Without JavaScript the frame never loads, the field stays empty, and the send is refused as not checked, as before. The help centre sets no `Content-Security-Policy` of its own; a host that adds one must allow `frame-src` for `APP_URL`'s origin and `script-src 'self'`.

**Setting it up.** In the Cloudflare dashboard, Turnstile → Add widget, with your helpdesk's hostname (the one in `APP_URL`), Managed mode. Put the site key in `wrangler.jsonc` as `TURNSTILE_SITE_KEY`, and `wrangler secret put TURNSTILE_SECRET_KEY` with the secret key. Then turn on "Spam protection" under Settings → Website widget.

**Testing.** Under the dev server, put both keys in `.dev.vars`. Cloudflare's test keys work on any hostname: site key `1x00000000000000000000AA` (always passes) with secret `1x0000000000000000000000000000000AA` (always passes) or `2x0000000000000000000000000000000AA` (always fails). The tests never call Siteverify: `tests/support/turnstile-world.ts` turns the keys on and stubs `fetch`.

## Hosting the Worker

A host (the cloud edition) builds its own Worker on this one instead of forking it. Its entry file imports `elegantsupport/worker` and `elegantsupport/worker/extensions`, registers at module load, then calls `createWorker()`:

- `registerRoutes("public" | "member", routes)`: its own `/api` routes, mounted after the open app's so they can't replace one. Member routes sit behind `requireMember`.
- `registerMemberGuard(guard)`: `guard(db, member, { isWrite, path })` runs on every signed-in `/api` request after the membership check, and before every MCP tool call, and may refuse it with a `RequestError` (a read-only workspace answers 402). `isWrite` is true for an `/api` request other than GET, HEAD or OPTIONS, and for an MCP tool that isn't read-only; `path` is the `/api` path, or `/mcp` for a tool call (`auth/member-guards.ts`). A refused tool call comes back to the agent as a tool result with `isError`.
- `registerPermission({ permission, grantedTo })`: a permission of its own (see "Permissions" above).
- `setInboundAddressPlan(plan)`: its own inbound domain (see "Email").
- `setAiModelSource(source)`: a managed model for the AI teammate instead of the customer's key (see "The AI teammate").
- `registerTrashKind(kind, rules)`: its own kind of record in Trash (add the kind to `TrashRecords` first). The Trash routes and the daily purge then handle it like the open app's kinds (`domain/trash-kinds.ts → findTrashKind`).
- `registerJobHandler(kind, handler)`: its own background job, run by the jobs runner with the same claiming and retries; queue it with `enqueueJob`. Prefix the kind with the host's name (`cloud.`).
- `closeFirstRunSetup()`: turns off `/api/install`, for a host whose workspaces start at its own sign-up.
- `setHelpCentreHosting({ workspaceFor, addressOf })`: which workspace's help centre answers `/help` on a hostname, and the address Settings → Help centre shows. The open app serves the oldest workspace at `/help` on its own address.

It then exports `createWorker()`'s result as its default and re-exports `WorkspaceRealtime`. Its tables come from its own migrations, applied after these. Sessions carry the workspace they act in; `moveSession` moves one to another of the person's workspaces.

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
