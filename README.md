# Elegant Support

A helpdesk your AI agents can work in too. Elegant Support is an open-source, AI-first helpdesk for SaaS teams: email, live chat and a help centre in one inbox, where your team, the AI teammate and your own AI agents (over MCP and the REST API) work the same queue.

![The Elegant Support inbox: views and tags on the left, the ticket list, an email thread with attachments, and the customer's details and licence on the right.](https://elegantsupport.ai/screenshot-inbox.webp)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Elegant-Products/elegantsupport)

Self-host it free on your own Cloudflare account with the button above, or let us host it: [start a 7-day free trial](https://app.elegantsupport.ai/sign-up) of Elegant Support Cloud, no card needed. More at [elegantsupport.ai](https://elegantsupport.ai).

## What it does

- **Email inbox.** Each mailbox gets a forwarding address. Forward your support address to it and customer email arrives as tickets. Replies go out from your support address once you confirm it and verify its domain.
- **Live chat widget.** One script tag puts chat, help articles and a contact form on your site.
- **Help centre.** Write articles in the knowledge base and publish them as a public help centre on your brand. It keeps its own sitemap, which `/robots.txt` names, so search engines find your articles by themselves; to have them read sooner, submit `https://<your address>/help/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
- **AI teammate.** It drafts replies for your team to review, or replies on its own to simple questions and hands off the rest, answering from your knowledge base. It runs on your own OpenAI or Anthropic key, with a daily limit you set.
- **MCP server and REST API.** Claude, ChatGPT and your own agents read and answer tickets in the same queue as your team. Webhooks tell other tools when something changes.
- **Team tools.** Views, tags, saved replies, automations, snooze, merge, bulk changes, satisfaction ratings and the Owner, Admin and Agent roles.
- **Your data.** Trash keeps deleted things for 30 days, and you can export everything as a ZIP.

## Run it

```bash
npm install
npm run dev        # http://localhost:5182, on mock data
npm run typecheck
npm test           # the Worker's tests, in the Workers runtime
npm run format
```

### Against the real backend

`npm run dev` always runs the Worker beside the dashboard (the Cloudflare Vite plugin); `VITE_API` decides which one the dashboard talks to. Mock is the default.

```bash
cp .dev.vars.example .dev.vars   # then fill in each secret it describes
npm run db:seed:local   # applies the migrations and loads the Elegant Products demo into the local D1
npm run dev:http        # VITE_API=http: the dashboard uses the Worker's /api
```

Sign in as `hello@elegantsupport.ai` (Asad, the demo's signed-in agent: `exampleIdentity` in `src/web/api/demo-identity.ts`) with the seed's demo password (`DEMO_PASSWORD` in `scripts/seed/demo-rows.ts`). Run the seed again for a fresh demo. How the Worker is organised: `src/worker/README.md`.

### The website widget (widget.js)

Customers paste `<script src="https://<your helpdesk>/widget.js" data-workspace="<embed key>" async></script>` onto their site; Settings → Website widget shows it with your embed key. `widget.js` is its own small build (`vite.widget.config.ts`): the same widget components as the dashboard's preview, with Preact standing in for React, drawn in a shadow root so the site's CSS and the widget's can't touch each other. `npm run build` writes it into `dist/client` and fails if it grows past 60 KB gzipped.

Under the dev server `/widget.js` is built on each request, and `/dev/widget-embed` loads it on a plain page with clashing styles, the way a customer's site would (`?key=<embed key>` for another workspace).

### Deploy

`npm run deploy` builds the dashboard for the Worker (`VITE_API=http`, so the demo data isn't shipped), applies the D1 migrations, then deploys the Worker with the dashboard as its static assets. Migrations run first so new code never meets an old schema. `wrangler.jsonc` names every resource and sets no account, so it works in any Cloudflare account (and from a Deploy to Cloudflare button). It leaves `APP_URL` empty, so the install takes the address its first-run setup is opened on; set `APP_URL` when you move it onto your own domain.

On a new Cloudflare account, create the database once before the first `npm run deploy`. The migrations run before `wrangler deploy`, which is the step that would create it, so without this they stop with "Couldn't find a D1 DB":

```bash
npx wrangler d1 create elegantsupport   # the database_name in wrangler.jsonc
npm run deploy
```

The Deploy to Cloudflare button sets up the database and the other resources itself.

An install needs three settings before it can send and receive email. The Deploy to Cloudflare button asks for the first two; with `npm run deploy`, set them in `wrangler.jsonc`. Set the token after the first deploy with `npx wrangler secret put POSTMARK_SERVER_TOKEN`, or in the Cloudflare dashboard under the Worker's Settings, Variables and Secrets.

| Setting                 | What it is for                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INBOUND_EMAIL_DOMAIN`  | The domain customer email is forwarded to, like `inbound.yourcompany.com`. Every mailbox gets its forwarding address on it. It must be on your Cloudflare account, with Email Routing on and its catch-all sent to this Worker. |
| `SYSTEM_EMAIL_FROM`     | Who invites, password resets and other account email come from. Its domain must be verified at Postmark.                                                                                                                        |
| `POSTMARK_SERVER_TOKEN` | A secret: your Postmark server's API token. Every email goes out through Postmark. Without it no email is sent, and each reply is marked Not delivered with "Email isn't set up".                                               |

The full email set-up, Postmark's sender domains and the optional secrets are in `src/worker/README.md`, "Self-hosting set-up".

To see a screen's error state, add `?fail=` with the API method names to the URL, for example `http://localhost:5182/inbox/all?fail=listTickets,getCustomer`. Those mock calls fail until the tab is closed; `?fail=` on its own clears the list. `?fail=attachmentUrl` breaks every attachment's file, to see the thumbnails' and the file viewer's error states. `?fail=uploadAttachment` stops every upload in the composer halfway. `?fail=bulkPartial` makes a bulk action in the ticket list fail for its first ticket, to see the partial-failure report.

To see the app as a brand-new workspace (no mailbox, teammates, articles or conversations, and the setup checklist showing), add `?seed=new`, for example `http://localhost:5182/inbox?seed=new`. The tab remembers it until it is closed; `?seed=` goes back to the Elegant Products example.

To start in light or dark colours whatever the system or the saved choice says, add `?scheme=light` or `?scheme=dark`. elegantsupport.ai frames the demo's pages with `?scheme=light`. The tab remembers it; `?scheme=` clears it.

elegantsupport.ai's frames show one part of the demo at a time: `?embed=page` shows a page without the sidebar, top bar and section menus, `?embed=palette` adds the command palette open, and `/embed/widget` is the widget preview on its own. Only the demo (the mock) has them (`src/web/embed.ts`).

A personal demo link, like `http://localhost:5182/inbox/unassigned?demo=AbC123`, starts the demo with someone else signed in: the dashboard looks the token up at `https://elegantsupport.ai/api/demo/<token>`, which answers `{"name": "Lena Fischer", "company": "Acme"}`, and the demo opens as Lena Fischer in an Acme workspace (the customers, conversations and teammates stay the example's). The token leaves the address straight away. When the lookup fails or doesn't know the token, the demo starts as Asad at Elegant Products. `VITE_DEMO_LOOKUP_URL` points the lookup somewhere else at build time, for local development. Only the mock does this (`src/web/api/demo-lookup.ts`).

## How the code is laid out

```
migrations/              The database schema as hand-written SQL, applied in order.
scripts/seed-demo.ts     Loads the mock's demo data into the local database, or a deployed one.
tests/                   The Worker's tests (Vitest in the Workers runtime).
wrangler.jsonc           The Worker, its D1 database, R2 bucket, Durable Object, cron and assets.
src/
  worker/                The backend: Hono API, auth, domain rules, jobs. See src/worker/README.md.
  shared/types.ts        The data shapes the API returns. Web and Worker both import these.
  shared/trash.ts        How long Trash keeps things (30 days) and the days-left sum. Web and Worker share it.
  shared/attachments.ts  What can be attached: the 20 MB limit and the blocked program types. Web and Worker share it.
  shared/satisfaction.ts Satisfaction ratings: the email delays, where a conversation's rating lives, and the CSAT sum. Web and Worker share it.
  shared/helpful-votes.ts "Was this helpful?" answers: the total and the share that said Yes. Web and Worker share it.
  shared/markdown.ts     Article Markdown as plain text, for the widget's previews and the help centre's excerpts. Web and Worker share it.
  shared/widget.ts       The widget's rules: settings limits, allowed sites, article suggestions, the contact form's checks. Web and Worker share it.
  shared/bulk.ts         How many tickets one bulk change request takes (the dashboard splits a bigger selection). Web and Worker share it.
  shared/inbox-views.ts  Which inbox view a ticket belongs in, each view's order and the counts. Web and Worker share it.
  shared/stores.ts       Store connections: the rule for a store's address, and the answer for an email a store doesn't know. Web and Worker share it.
  shared/data-export.ts  Export data: how long an archive is kept, its file name and its README.txt. Web and Worker share it.
  shared/zip.ts          Writes a ZIP one compressed file at a time, for the data export. Web and Worker share it.
  web/
    api/client.ts        ApiClient: everything the dashboard can ask the backend.
    api/index.ts         Picks the implementation: the mock, or the Worker client when VITE_API=http.
    api/http/            ApiClient against the Worker, one file per area.
    api/mock/            In-memory mock with example data for "Elegant Products".
    api/queries.ts       React Query hooks. Screens read and write data only through these.
    components/          The shared component library. Gallery at /dev/components.
    lib/                 Small helpers with no UI: formatting, validation, colour, storage, debounce.
    screens/             One folder per area: inbox, people (customers and staff), kb, settings, auth, gallery.
    shell/               The frame around every page: sidebar, top bar, the Back button and its history, availability, live updates.
    search/              The command palette (⌘K): grouped search, quick actions, recent searches.
    notifications/       The top bar's bell and notifications panel, how notifications about one ticket group, and marking them read when the ticket opens.
    trash/               Trash: moving to Trash with Undo, the Trash page and its tabs, and the notice on a trashed record.
    shortcuts/           Keyboard shortcuts: bindings, the Shift overlay, per-agent rebinding.
    setup/               The first-run setup checklist: its card, the sidebar's progress ring, the /setup page and the open app's steps.
    theme/               Accent colour and light/dark mode for each agent.
    widget/              The website widget: its steps (one WidgetFlow), the dashboard's preview, and embed/, the source of widget.js.
    help-centre/         Settings → Help centre and the dashboard's links to the public help centre. The Worker renders the help centre itself (src/worker/help-centre).
    extensions.ts        Extension points: nav items, settings sections, routes, commands, shortcuts, notification kinds, Trash kinds, setup checklist steps, slots.
    core.tsx             Registers the open-source app's own nav, settings, commands and shortcuts.
    start.tsx            Starts the dashboard: styles, strings, core.tsx, then the app.
    index.ts             The import surface for extensions (see below).
    i18n/locales/en/     Every user-facing string, one JSON file per area.
    styles/tokens.css    Every colour and size. The only file allowed to hold a hex value.
```

## What's in this repository

Everything a team needs to run its own helpdesk: one workspace, the Owner, Admin and Agent roles, the inbox, people, the knowledge base and help centre, Trash, the setup checklist, every workspace setting, the REST API and MCP server. No feature here is locked or waits for an upgrade.

The hosted edition at elegantsupport.ai lives in a separate private repository. It builds on this app through the extension points below and adds what only a hosted service needs, like billing. Nothing in this repository imports from it.

## Building on this app

`package.json` exports a small import surface. Use these entries, never paths into `src`:

| Import                             | What it gives you                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `elegantsupport/web/start`         | `startApp()`. Importing it loads the styles and strings and registers the open app's screens.                                                                                                                                                                                                                                         |
| `elegantsupport/web`               | The extension points (`registerNavItem`, `registerSettingsGroup`, `registerSettingsSection`, `registerRoute`, `registerSlot`, `registerTrashKind`, `registerSetupStep`, `setHostAiModel`…), `addLocaleFiles` for your own string namespaces, the shared components, the API client and query hooks, and the helpers extensions reuse. |
| `elegantsupport/web/mock`          | What an extension's mock may use from the open mock: `respond()`, the in-memory store and the Trash registry.                                                                                                                                                                                                                         |
| `elegantsupport/shared`            | The data shapes and the rules the web app and the Worker share. Add a kind of Trash by augmenting `TrashRecords`.                                                                                                                                                                                                                     |
| `elegantsupport/worker`            | The Worker for a host to build on: `createWorker()`, the `WorkspaceRealtime` Durable Object, and what a host's own routes need (database tables, `requireMember`/`requirePermission`, sessions, `RequestError`, validation). See `src/worker/README.md`, "Hosting the Worker".                                                        |
| `elegantsupport/worker/extensions` | The Worker's extension points: `registerRoutes`, `registerMemberGuard`, `registerPermission`, `setInboundAddressPlan`.                                                                                                                                                                                                                |

An extension's entry file imports `elegantsupport/web/start`, then its own registrations, then calls `startApp()`.

## Rules for contributors

- **Data:** screens never call `fetch`. Add a method to `ApiClient`, implement it in the mock and in `api/http/`, expose a hook in `queries.ts`.
- **Components:** every control is a shared component (`Button`, `TextInput`, `Select`, `Textarea`…). Page classes place things; they never change a control's height, padding, border or background. Need a new look? Add a variant to the component and show it in the gallery.
- **States:** every section handles loading (skeleton), error (message + Try again), empty (why it's empty + what to do next) and success.
- **Strings:** every user-facing string goes through i18next (`useTranslation("<area>")`), looked up inside components.
- **Readable code:** named variables over nested ternaries, short named functions, plain loops.

## License

AGPL-3.0: see [LICENSE](LICENSE). Contributions need a signed [Contributor License Agreement](CLA.md); a bot asks for it on your first pull request.
