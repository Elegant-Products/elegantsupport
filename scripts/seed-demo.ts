/**
 * Loads the mock's "Assistant for Basecamp" demo into a D1 database: the local one
 * (`npm run db:seed:local`), or with `--remote --config <wrangler config>` a deployed one,
 * as the cloud repo's `npm run deploy:demo` does for the public demo's help centre.
 * It applies the migrations, removes any earlier demo, then inserts the rows from
 * seed/demo-rows.ts. Run it again whenever you want a fresh demo.
 *
 * The SQL is written by Drizzle from the same schema the Worker uses, captured
 * instead of run, and handed to `wrangler d1 execute --local` as one file.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "../src/worker/db/schema";
import * as fixtures from "../src/web/api/mock/fixtures";
import { DEMO_PASSWORD, demoRows, type DemoRows } from "./seed/demo-rows";
import { webhookRows } from "./seed/webhook-rows";

const { values: options } = parseArgs({
  options: {
    remote: { type: "boolean", default: false },
    config: { type: "string" },
  },
});

const SQL_FILE = ".wrangler/seed.sql";
/** wrangler.jsonc → r2_buckets. */
const BUCKET = "elegantsupport-files";

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "1" : "0";
  }
  return `'${String(value).replaceAll("'", "''")}'`;
}

/** Drizzle's insert SQL with its parameters written in, as one statement. */
function withValues(sql: string, params: unknown[]): string {
  let index = 0;
  const filled = sql.replaceAll("?", () => {
    const literal = sqlLiteral(params[index]);
    index += 1;
    return literal;
  });
  return `${filled};`;
}

const statements: string[] = [];
const capture = drizzle(
  async (sql, params) => {
    statements.push(withValues(sql, params));
    return { rows: [] };
  },
  { schema },
);

/** Runs a command, showing its output only when it fails (wrangler prints every statement's result). */
function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

/** wrangler's flags for the database to seed: local or deployed, and the config that names it. */
function databaseFlags(): string[] {
  const flags = [options.remote ? "--remote" : "--local"];
  if (options.config) {
    flags.push(`--config=${options.config}`);
  }
  return flags;
}

/** The demo's attachments go into the local R2 bucket from public/demo-files, where the mock reads them. */
function putDemoFiles(attachments: DemoRows["attachments"]): void {
  for (const file of attachments) {
    const object = `${BUCKET}/${file.storageKey}`;
    run("npx", ["wrangler", "r2", "object", "put", object, "--local", `--file=public/demo-files/${file.fileName}`, `--content-type=${file.contentType}`]);
  }
}

async function main(): Promise<void> {
  const rows = await demoRows();

  // A fresh demo: deleting the workspace removes every row that belongs to it, and the
  // teammates' accounts go by id (their email may have been changed since) or email.
  statements.push(`DELETE FROM workspaces WHERE id = ${sqlLiteral(fixtures.workspace.id)};`);
  for (const user of rows.users) {
    statements.push(`DELETE FROM users WHERE id = ${sqlLiteral(user.id)} OR email = ${sqlLiteral(user.email)};`);
  }

  // Parents before children, so every reference already exists.
  await capture.insert(schema.workspaces).values(rows.workspaces);
  await capture.insert(schema.roles).values(rows.roles);
  await capture.insert(schema.users).values(rows.users);
  await capture.insert(schema.agents).values(rows.agents);
  await capture.insert(schema.teams).values(rows.teams);
  await capture.insert(schema.teamMembers).values(rows.teamMembers);
  await capture.insert(schema.mailboxes).values(rows.mailboxes);
  await capture.insert(schema.tags).values(rows.tags);
  await capture.insert(schema.customers).values(rows.customers);
  await capture.insert(schema.tickets).values(rows.tickets);
  await capture.insert(schema.ticketTags).values(rows.ticketTags);
  await capture.insert(schema.messages).values(rows.messages);
  await capture.insert(schema.attachments).values(rows.attachments);
  await capture.insert(schema.notifications).values(rows.notifications);
  await capture.insert(schema.savedReplies).values(rows.savedReplies);
  await capture.insert(schema.kbCategories).values(rows.kbCategories);
  await capture.insert(schema.kbArticles).values(rows.kbArticles);
  await capture.insert(schema.workspaceSettings).values(rows.workspaceSettings);
  await capture.insert(schema.automationRules).values(rows.automationRules);
  await capture.insert(schema.automationRoundRobin).values(rows.automationRoundRobin);
  await capture.insert(schema.apiKeys).values(rows.apiKeys);
  await capture.insert(schema.mcpConnections).values(rows.mcpConnections);
  await capture.insert(schema.mcpConnectionWorkspaces).values(rows.mcpConnectionWorkspaces);
  await capture.insert(schema.invites).values(rows.invites);
  await capture.insert(schema.passwordResets).values(rows.passwordResets);
  const webhooks = webhookRows();
  await capture.insert(schema.webhookEndpoints).values(webhooks.webhookEndpoints);
  await capture.insert(schema.webhookDeliveries).values(webhooks.webhookDeliveries);

  mkdirSync(".wrangler", { recursive: true });
  writeFileSync(SQL_FILE, statements.join("\n"));

  run("npx", ["wrangler", "d1", "migrations", "apply", "DB", ...databaseFlags()]);
  run("npx", ["wrangler", "d1", "execute", "DB", ...databaseFlags(), `--file=${SQL_FILE}`]);
  if (options.remote) {
    // The public demo has no bucket: only its help centre reads these rows, and its dashboard reads the files from /demo-files.
    console.log(`Seeded ${rows.tickets.length} tickets for ${fixtures.workspace.name} into the deployed database.`);
    return;
  }
  putDemoFiles(rows.attachments);
  console.log(`Seeded ${rows.tickets.length} tickets for ${fixtures.workspace.name}. Sign in as ${rows.users[0].email} with the password "${DEMO_PASSWORD}".`);
}

await main();
