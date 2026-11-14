/**
 * Settings → Export data: a ZIP of JSON files with everything the workspace holds, so a
 * team can leave with its data. The Worker writes it (worker/domain/data-export-*.ts);
 * this file holds what the Worker, the mock and the screen share: how long an archive
 * is kept, how big each file gets, the archive's file name and its README.txt.
 */

/** How long a finished archive can be downloaded. Then it and its record are deleted. */
export const DATA_EXPORT_KEEP_DAYS = 7;

/** Conversations, customers and articles come in numbered files of at most this many each. */
export const DATA_EXPORT_RECORDS_PER_FILE = 1000;

/** "Elegant Products export 2026-10-28.zip", from the day the export started. */
export function dataExportFileName(workspaceName: string, startedAt: string): string {
  return `${workspaceName} export ${startedAt.slice(0, 10)}.zip`;
}

/**
 * The README.txt at the top of the archive. It is part of the archive's format, like the
 * JSON keys, so it is in English whatever the dashboard's language.
 */
export function dataExportReadme(workspaceName: string, exportedAt: string): string {
  const perFile = DATA_EXPORT_RECORDS_PER_FILE.toLocaleString("en");
  return `Elegant Support data export
Workspace: ${workspaceName}
Exported: ${exportedAt}

This archive holds everything in the workspace except the files attached to messages
and anything in Trash. Every file is JSON in UTF-8. Times are ISO 8601 in UTC.

Each record has the same shape the workspace's REST API returns for it. Records point
at each other by id: a conversation's customerId is the id of a customer in
customers/, its tagIds are ids in tags.json, an agent's roleId is the id of a role in
workspace.json, and so on.

FILES

workspace.json
  The workspace and its settings: roles, mailboxes, the help centre, the website
  widget, the AI teammate, satisfaction ratings, business hours, auto-close,
  automation rules and webhook endpoints. Secrets are left out: the AI teammate's
  API key and the webhooks' signing secrets show only their last four characters.

agents.json
  Teammates, with their role and teams. No passwords.

teams.json
tags.json
saved-replies.json
help-centre/categories.json
  One list each.

help-centre/articles/0001.json, 0002.json, ...
  Help centre articles, at most ${perFile} in each file. Bodies are Markdown.

customers/0001.json, 0002.json, ...
  Customers, at most ${perFile} in each file.

conversations/0001.json, 0002.json, ...
  Conversations in order of their number, at most ${perFile} in each file (fewer
  when they are long). Each has every message in its thread, oldest first: the
  customer's messages, replies, internal notes, and events such as a merge or a
  satisfaction rating.

ATTACHMENTS

Files attached to messages are not in this archive. Each message lists its
attachments with their id, name, type and size. To download one, send
GET /api/attachments/<id> to your helpdesk with an API key from
Settings > API and MCP in the header "Authorization: Bearer <key>".
`;
}
