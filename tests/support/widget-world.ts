import type { Id, SatisfactionSettings, StoredWidgetSettings } from "../../src/shared/types";
import { mailboxes, workspaceSettings } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { callApi, db } from "./world";

/** Widget and satisfaction settings for the widget chat tests, and calls as the widget makes them. */

const NOW = new Date().toISOString();

export const SITE = "https://lumenplugins.com";

/** A workspace's widget with live chat on, allowed on lumenplugins.com, with a fresh embed key; and a mailbox for its chats. */
export async function addWidget(workspaceId: Id, changes: Partial<StoredWidgetSettings> = {}): Promise<string> {
  const embedKey = newId("wk");
  const settings: StoredWidgetSettings = {
    enabled: true,
    embedKey,
    allowedDomains: ["lumenplugins.com"],
    layout: "tabs",
    position: "right",
    launcherLabel: "Help",
    welcomeMessage: "Hi!",
    articleSuggestions: false,
    aiAnswers: false,
    nameField: "optional",
    subjectField: "hidden",
    attachments: false,
    spamProtection: false,
    liveChat: true,
    aiFirstResponder: false,
    chatEmail: "required",
    ...changes,
  };
  await db.insert(workspaceSettings).values({ workspaceId, kind: "widget", value: settings, updatedAt: NOW });
  const mailboxId = newId("mb");
  await db.insert(mailboxes).values({
    id: mailboxId,
    workspaceId,
    name: "Support",
    supportAddress: "support@example.com",
    forwardingAddress: `${mailboxId}@inbound.example.com`,
    forwardingVerified: true,
    supportAddressConfirmed: false,
    outboundStatus: "verified",
    createdAt: NOW,
  });
  return embedKey;
}

export async function addSatisfaction(workspaceId: Id, changes: Partial<SatisfactionSettings> = {}): Promise<void> {
  const settings: SatisfactionSettings = { enabled: true, question: "How did we do?", askForComment: true, delayHours: 0, ...changes };
  await db.insert(workspaceSettings).values({ workspaceId, kind: "satisfaction", value: settings, updatedAt: NOW });
}

interface WidgetCall {
  token?: string;
  origin?: string;
  ip?: string;
}

/** A call from the widget on a customer's page: their site's Origin, the chat's token once it has one. */
export function callWidget(path: string, method: string, body: unknown, call: WidgetCall = {}): Promise<Response> {
  const headers: Record<string, string> = { Origin: call.origin ?? SITE, "CF-Connecting-IP": call.ip ?? newId("ip") };
  if (call.token) {
    headers.Authorization = `Bearer ${call.token}`;
  }
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  return callApi(path, init);
}
