import type {
  Agent,
  AgentPreferences,
  AiSettings,
  Attachment,
  ApiKey,
  ConversationEvent,
  Customer,
  FluentCartSettings,
  HelpCentreSettingsInput,
  KbArticle,
  KbCategory,
  LiveChat,
  Mailbox,
  McpConnection,
  Message,
  Notification,
  Role,
  SatisfactionRating,
  SavedReply,
  Tag,
  Team,
  Ticket,
  TicketChannel,
  StoredWidgetSettings,
  WidgetSite,
  Workspace,
} from "../../../shared/types";
import { fillSignature } from "../../../shared/signature";
import { BUILT_IN_ROLES } from "../../../shared/roles";
import { DEFAULT_AGENT_PREFERENCES } from "../../../shared/agent-preferences";
import { readStartingIdentity } from "./starting-identity";
import { firstLine } from "../../../shared/message-preview";
import { ratingsByMessage } from "./rating-fixtures";
import { automationRules } from "./automation-fixtures";
import { DEFAULT_AI_DAILY_CALL_LIMIT } from "../../../shared/ai";

/**
 * Example data for the dummy frontend: "Assistant for Basecamp", a small SaaS
 * team answering support for its Chrome extension and web app. Every feature,
 * plan and price the tickets and articles name is Assistant for Basecamp's own.
 * Timestamps are relative to page load so the inbox always looks current.
 */

const now = Date.now();

/** The signed-in agent and their workspace (starting-identity.ts). */
const me = readStartingIdentity();

/** The signed-in agent's first name, for the lines that call them by it. */
const myFirstName = me.agentName.split(" ")[0];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function ago(ms: number): string {
  return new Date(now - ms).toISOString();
}

/** For a record's trashedAt: when it was trashed, or null when it isn't in Trash. */
function agoOrNull(ms: number | null): string | null {
  if (ms === null) {
    return null;
  }
  return ago(ms);
}

export const workspace: Workspace = {
  id: "ws_elegant",
  name: me.workspaceName,
  defaultLanguage: "en",
  timezone: "Europe/London",
  // Elegant Support's own claret, so the demo and the website's screenshots are in our colours.
  brandColor: "#9b2242",
  // No logo yet, so the help centre and widget show the initials until one is uploaded in Settings → Branding.
  logoUrl: null,
};

/** Agent stats are made-up numbers until the backend counts real replies. */
export const agents: Agent[] = [
  {
    id: "ag_asad",
    name: me.agentName,
    email: me.agentEmail,
    roleId: "owner",
    status: "active",
    availability: "online",
    avatarUrl: null,
    jobTitle: "Founder",
    teamIds: ["tm_billing"],
    stats: { avgFirstResponseMinutes: 18, chatsHandled: 42 },
    trashedAt: null,
  },
  {
    id: "ag_daniel",
    name: "Daniel Ortiz",
    email: "daniel@getassistant.io",
    roleId: "admin",
    status: "active",
    availability: "online",
    avatarUrl: "/demo-files/avatars/daniel-ortiz.png",
    jobTitle: "Support engineer",
    teamIds: ["tm_product", "tm_billing"],
    stats: { avgFirstResponseMinutes: 9, chatsHandled: 87 },
    trashedAt: null,
  },
  {
    id: "ag_mei",
    name: "Mei Tanaka",
    email: "mei@getassistant.io",
    roleId: "agent",
    status: "active",
    availability: "away",
    avatarUrl: "/demo-files/avatars/mei-tanaka.png",
    jobTitle: "Product specialist",
    teamIds: ["tm_product"],
    stats: { avgFirstResponseMinutes: 12, chatsHandled: 63 },
    trashedAt: null,
  },
  {
    id: "ag_jonas",
    name: "Jonas Berg",
    email: "jonas@getassistant.io",
    roleId: "agent",
    status: "invited",
    availability: "away",
    avatarUrl: null,
    jobTitle: "",
    teamIds: [],
    stats: { avgFirstResponseMinutes: null, chatsHandled: 0 },
    trashedAt: null,
  },
  {
    id: "ag_leo",
    name: "Leo Hart",
    email: "leo@getassistant.io",
    roleId: "agent",
    status: "active",
    availability: "away",
    avatarUrl: null,
    jobTitle: "Billing support",
    teamIds: [],
    stats: { avgFirstResponseMinutes: 25, chatsHandled: 14 },
    trashedAt: ago(20 * DAY),
  },
];

/** Owner, Admin and Agent (shared/roles.ts). An extension's mock adds its own roles to the same list. */
export const roles: Role[] = BUILT_IN_ROLES.map((role) => ({ ...role, builtIn: true, trashedAt: null }));

export const teams: Team[] = [
  {
    id: "tm_product",
    name: "Product support",
    description: "Sign-in, the extension, Kanban, custom fields, automations and MCP.",
    memberIds: ["ag_daniel", "ag_mei"],
    trashedAt: null,
  },
  {
    id: "tm_billing",
    name: "Billing",
    description: "Plans, trials, refunds and invoices.",
    memberIds: ["ag_asad", "ag_daniel"],
    trashedAt: null,
  },
  {
    id: "tm_weekend",
    name: "Weekend cover",
    description: "Saturday and Sunday shifts during launches.",
    memberIds: ["ag_mei", "ag_leo"],
    trashedAt: ago(9 * DAY),
  },
];

export const preferences: AgentPreferences = DEFAULT_AGENT_PREFERENCES;

/** The signed-in agent. */
export const currentAgentId = "ag_asad";

/** What the mock keeps about the signed-in agent's profile beyond their Agent. */
export interface ProfileRecord {
  /** Markdown with variables; see shared/signature.ts. */
  signature: string;
  pendingEmail: string | null;
  /** Null until the agent changes it: until then any current password of 8 or more characters works, the same demo rule as sign-in. */
  password: string | null;
}

export const profile: ProfileRecord = {
  signature: "**{agent.name}**  \n{agent.jobTitle}, {workspace.name}\n\nAnswers to most questions are in our [help centre](https://getassistant.io/help/).",
  pendingEmail: null,
  password: null,
};

/**
 * The demo install's inbound domain, its own, as on any self-hosted install: Email
 * Routing on it sends the mailboxes' forwarded mail to the Worker.
 */
export const inboundEmailDomain = "inbound.getassistant.io";

/**
 * The cloud's real MCP address. The real Worker answers with its own origin; the demo
 * shows this one instead, so a screenshot or the live demo never shows localhost or the
 * demo's host, which serves no MCP, and a visitor who copies it gets an address that works.
 */
export const mcpServerUrl = "https://app.elegantsupport.ai/mcp";

/** Support is Assistant for Basecamp's real support address; Billing is the demo's own. */
export const mailboxes: Mailbox[] = [
  {
    id: "mb_support",
    name: "Support",
    supportAddress: "hello@getassistant.io",
    forwardingAddress: "hello@inbound.getassistant.io",
    forwardingVerified: true,
    supportAddressConfirmed: true,
    outboundStatus: "verified",
  },
  {
    id: "mb_billing",
    name: "Billing",
    supportAddress: "billing@getassistant.io",
    forwardingAddress: "billing@inbound.getassistant.io",
    forwardingVerified: true,
    supportAddressConfirmed: true,
    outboundStatus: "verified",
  },
];

export const tags: Tag[] = [
  { id: "tg_bug", name: "Bug", color: "claret", trashedAt: null },
  { id: "tg_billing", name: "Billing", color: "amber", trashedAt: null },
  { id: "tg_refund", name: "Refund", color: "violet", trashedAt: null },
  { id: "tg_feature", name: "Feature request", color: "blue", trashedAt: null },
  { id: "tg_basecamp", name: "Basecamp sync", color: "green", trashedAt: null },
  { id: "tg_howto", name: "How-to", color: "slate", trashedAt: null },
  { id: "tg_mcp", name: "MCP", color: "violet", trashedAt: null },
  { id: "tg_bfcm", name: "Black Friday", color: "amber", trashedAt: ago(15 * DAY) },
];

export const customers: Customer[] = [
  {
    id: "cu_ava",
    name: "Ava Thompson",
    email: "ava@divigallery.com",
    company: "Divi Gallery",
    createdAt: ago(210 * DAY),
    ticketCount: 4,
    lastSeenAt: ago(12 * MINUTE),
    trashedAt: null,
  },
  {
    id: "cu_marco",
    name: "Marco Rossi",
    email: "marco@collabwp.com",
    company: "CollabWP",
    createdAt: ago(90 * DAY),
    ticketCount: 2,
    lastSeenAt: ago(2 * HOUR),
    trashedAt: null,
  },
  {
    id: "cu_priya",
    name: "Priya Nair",
    email: "priya@getdivivault.com",
    company: "DiviVault",
    createdAt: ago(30 * DAY),
    ticketCount: 4,
    lastSeenAt: ago(40 * MINUTE),
    trashedAt: null,
  },
  {
    id: "cu_tom",
    name: "Tom Becker",
    email: "tom@shipbench.ai",
    company: "ShipBench",
    createdAt: ago(400 * DAY),
    ticketCount: 6,
    lastSeenAt: ago(1 * DAY),
    trashedAt: null,
  },
  {
    id: "cu_lucia",
    name: "Lucía Fernández",
    email: "lucia@divicake.com",
    company: "Divi Cake",
    createdAt: ago(5 * DAY),
    ticketCount: 1,
    lastSeenAt: ago(3 * HOUR),
    trashedAt: null,
  },
  {
    id: "cu_kwame",
    name: "Kwame Mensah",
    email: "kwame@divicake.com",
    company: "Divi Cake",
    createdAt: ago(150 * DAY),
    ticketCount: 2,
    lastSeenAt: ago(5 * HOUR),
    trashedAt: null,
  },
  {
    id: "cu_hannah",
    name: "Hannah Clarke",
    email: "hannah@getdivivault.com",
    company: "DiviVault",
    createdAt: ago(12 * DAY),
    ticketCount: 1,
    lastSeenAt: ago(6 * HOUR),
    trashedAt: null,
  },
  {
    id: "cu_noah",
    name: "Noah Williams",
    email: "noah@shipbench.ai",
    company: "ShipBench",
    createdAt: ago(60 * DAY),
    ticketCount: 2,
    lastSeenAt: ago(25 * MINUTE),
    trashedAt: null,
  },
  {
    id: "cu_jake",
    name: "Jake Miller",
    email: "jake@divigallery.com",
    company: "Divi Gallery",
    createdAt: ago(7 * DAY),
    ticketCount: 1,
    lastSeenAt: ago(7 * DAY),
    trashedAt: ago(6 * DAY),
  },
];

/** During the demo, Ava replies to her closed Kanban ticket, which reopens it (see live-chat.ts). */
export const closedTicketFollowUp = {
  ticketId: "tk_1033",
  body: "Chrome updated the extension, but our biggest board still stops at 100 cards. The smaller projects show everything now.",
};

/** The customer whose chat arrives during the demo (see live-chat.ts). Not in the list until then. */
export const arrivingChatCustomer: Customer = {
  id: "cu_elena",
  name: "Elena Petrova",
  email: "elena@collabwp.com",
  company: "CollabWP",
  createdAt: ago(70 * DAY),
  ticketCount: 1,
  lastSeenAt: ago(0),
  trashedAt: null,
};

interface TicketSeed {
  id: string;
  number: number;
  subject: string;
  status: Ticket["status"];
  priority: Ticket["priority"];
  assignee: Ticket["assignee"];
  mailboxId: string;
  channel: Ticket["channel"];
  chat: ChatSeed | null;
  tagIds: string[];
  customerId: string;
  unread: boolean;
  /** How long ago it was moved to Trash; null when it isn't in Trash. */
  trashedMsAgo: number | null;
  createdMsAgo: number;
  /**
   * Oldest first. Each entry is [kind, author id, body, ms ago]. For an
   * "event" entry the body slot holds the event ("joined", "ended" or
   * "rated"); a "rated" event's score and comment are in rating-fixtures.ts.
   */
  thread: ThreadEntry[];
}

type ThreadEntry = [Message["kind"], string, string, number];

interface ChatSeed {
  status: LiveChat["status"];
  customerOnline: boolean;
  /** How long the customer has waited for a person; null once someone joined. */
  waitingMsAgo: number | null;
}

const ticketSeeds: TicketSeed[] = [
  {
    id: "tk_1045",
    number: 1045,
    subject: "Do new teammates cost extra?",
    status: "open",
    priority: "normal",
    assignee: { kind: "none" },
    mailboxId: "mb_billing",
    channel: "email",
    chat: null,
    tagIds: [],
    customerId: "cu_priya",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 4 * MINUTE,
    thread: [
      [
        "customer",
        "cu_priya",
        "Hi,\n\nWe pay yearly for Assistant. Two freelancers join our Basecamp next week. Do we need to add seats for them, or does our plan already cover them?\n\nThanks,\nPriya",
        4 * MINUTE,
      ],
    ],
  },
  {
    id: "tk_1044",
    number: 1044,
    subject: "No Transcribe button under one voice note",
    status: "pending",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "ended", customerOnline: false, waitingMsAgo: null },
    tagIds: ["tg_howto"],
    customerId: "cu_kwame",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 7 * MINUTE,
    thread: [
      [
        "customer",
        "cu_kwame",
        "One voice note in our client project has no Transcribe button under it. The other notes in the same thread have one.",
        7 * MINUTE,
      ],
      ["event", "ag_asad", "joined", 6 * MINUTE],
      ["reply", "ag_asad", "Hi Kwame. Was that note recorded with Basecamp's own mic, or added to the comment another way?", 5 * MINUTE],
      ["customer", "cu_kwame", "I'm not sure, a teammate added it. I'll ask them and get back to you.", 3 * MINUTE],
      ["reply", "ag_asad", "No problem. I'll keep this open, and you can reply to the email copy of this chat when you're ready.", 150_000],
      ["event", "ag_asad", "ended", 2 * MINUTE],
      ["event", "cu_kwame", "rated", 100_000],
    ],
  },
  {
    id: "tk_1043",
    number: 1043,
    subject: "Switching from monthly to yearly",
    status: "open",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_billing",
    channel: "chat",
    chat: { status: "active", customerOnline: true, waitingMsAgo: null },
    tagIds: ["tg_billing"],
    customerId: "cu_marco",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 9 * MINUTE,
    thread: [
      ["customer", "cu_marco", "Hi, we're on the monthly plan. Can we switch to yearly now, or do we have to wait until this month runs out?", 9 * MINUTE],
      ["reply", "ai", "Plan changes depend on your billing history, so I'll bring in someone from the team to check your account.", 8 * MINUTE],
      ["event", "ag_asad", "joined", 7 * MINUTE],
      [
        "reply",
        "ag_asad",
        `Hi Marco, ${myFirstName} here. You can switch now, from the Billing page in your Assistant dashboard. Yearly is $290, so you get two months free. I'm sending you the link.`,
        6 * MINUTE,
      ],
      ["customer", "cu_marco", "Great, thank you. Will our custom fields and saved views stay as they are after switching?", 1 * MINUTE],
    ],
  },
  {
    id: "tk_1042",
    number: 1042,
    subject: "Tags and statuses vanished from our to-dos",
    status: "open",
    priority: "urgent",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "waiting", customerOnline: true, waitingMsAgo: 3 * MINUTE },
    tagIds: ["tg_bug", "tg_basecamp"],
    customerId: "cu_priya",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 14 * MINUTE,
    thread: [
      [
        "customer",
        "cu_priya",
        "Hi team,\n\nSince this morning the tag and status pills are gone from every to-do in our Basecamp, and the Kanban page only shows a spinner. Nothing changed on our side, and it's the same for everyone on the team.\n\nThe console shows: `Uncaught TypeError: Cannot read properties of null (reading 'querySelector')`.\n\nCan you help urgently? We plan our week from the board, and today's planning is on hold.",
        14 * MINUTE,
      ],
      [
        "reply",
        "ai",
        "That error usually means Chrome is still running an older copy of the extension. Could you quit and reopen Chrome, then refresh your Basecamp tab?",
        13 * MINUTE,
      ],
      ["customer", "cu_priya", "Restarted Chrome, it's still the same. Can I talk to a person, please?", 4 * MINUTE],
      ["reply", "ai", "I've passed this to a teammate, who will reply here soon.", 3 * MINUTE],
    ],
  },
  {
    id: "tk_1041",
    number: 1041,
    subject: "Connecting Claude to Assistant with MCP",
    status: "open",
    priority: "normal",
    assignee: { kind: "ai" },
    mailboxId: "mb_support",
    channel: "widget",
    chat: null,
    tagIds: ["tg_mcp"],
    customerId: "cu_ava",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 38 * MINUTE,
    thread: [
      [
        "customer",
        "cu_ava",
        "Hello, I'd like Claude to set statuses and fields for us, but I can't work out which address to give it for your MCP server. Where do I find it?",
        38 * MINUTE,
      ],
      [
        "reply",
        "ai",
        "Hi Ava,\n\nAssistant's MCP server is at `https://api.getassistant.io/mcp`. Create a token on the MCP page of your Assistant dashboard, with read or write access, and add the server to Claude with that token. Claude can then read and change your custom fields, saved views, automations and WIP limits. Your to-dos and cards themselves stay on Basecamp's own API.\n\nIf it still doesn't connect, reply here and a teammate will take a look.",
        31 * MINUTE,
      ],
      ["customer", "cu_ava", "That worked, thank you! Quick one: does a read token let Claude see every project in our Basecamp?", 12 * MINUTE],
    ],
  },
  {
    id: "tk_1040",
    number: 1040,
    subject: "Refund request: we already had a plan",
    status: "open",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_billing",
    channel: "email",
    chat: null,
    tagIds: ["tg_refund"],
    customerId: "cu_hannah",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 3 * HOUR,
    thread: [
      [
        "customer",
        "cu_hannah",
        "Hi, I subscribed to the monthly plan for our Basecamp last week, then found out Priya already pays yearly for the same account. Can you refund my charge and cancel my subscription?",
        3 * HOUR,
      ],
      ["event", "ar_refunds", "assignedByRule", 3 * HOUR],
      [
        "note",
        "ag_daniel",
        `It's a duplicate: the account already has Priya's yearly plan, so Hannah's checkout went through as a second subscription. Cancel hers in Stripe and refund the $29. ${myFirstName}, can you do that and reply?`,
        2 * HOUR,
      ],
    ],
  },
  {
    id: "tk_1039",
    number: 1039,
    subject: "Custom field pills missing on Card Table cards",
    status: "open",
    priority: "high",
    assignee: { kind: "agent", agentId: "ag_mei" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_bug"],
    customerId: "cu_tom",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 5 * HOUR,
    thread: [
      [
        "customer",
        "cu_tom",
        "Since Basecamp's update on Tuesday, our Priority and Client pills no longer show on cards in the Card Table. They still show on to-dos, and the values are there when we open a card. The console log and our system info are attached.",
        5 * HOUR,
      ],
      [
        "reply",
        "ag_mei",
        "Thanks Tom. I can reproduce it: Basecamp changed how Card Table cards are built, so the extension no longer finds where to put the pills. Your values are safe, and the fix is going into our next extension update. I'll update you as soon as it's live in the Chrome Web Store.",
        4 * HOUR,
      ],
      ["customer", "cu_tom", "Great, thanks. Any ETA for the update?", 1 * HOUR],
    ],
  },
  {
    id: "tk_1038",
    number: 1038,
    subject: "Can automations run on a schedule?",
    status: "open",
    priority: "low",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "widget",
    chat: null,
    tagIds: ["tg_feature"],
    customerId: "cu_lucia",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 7 * HOUR,
    thread: [
      [
        "customer",
        "cu_lucia",
        "Hola! Can an automation run on a schedule, like every Monday at 9? I'd like it to move last week's finished cards to an archive column. I couldn't find it in the docs.",
        7 * HOUR,
      ],
    ],
  },
  {
    id: "tk_1037",
    number: 1037,
    subject: "Two Basecamp accounts: one plan or two?",
    status: "pending",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_daniel" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_billing", "tg_howto"],
    customerId: "cu_kwame",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 1 * DAY,
    thread: [
      ["customer", "cu_kwame", "We run two Basecamp accounts, one for client work and one for our own team. Does our lifetime plan cover both?", 1 * DAY],
      [
        "reply",
        "ag_daniel",
        "Hi Kwame, each Basecamp account is its own workspace in Assistant, with its own plan. Your lifetime plan covers the client account and everyone in it, so the second account needs a plan of its own. Let me know which plan you'd like for it and I'll check everything on our side.",
        22 * HOUR,
      ],
    ],
  },
  {
    id: "tk_1036",
    number: 1036,
    subject: "Automation stopped completing to-dos",
    status: "open",
    priority: "high",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_bug", "tg_basecamp"],
    customerId: "cu_noah",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 2 * DAY,
    thread: [
      [
        "customer",
        "cu_noah",
        "We have an automation: when Status changes to Done, complete the to-do. It worked for weeks, but since Monday it misses some to-dos, and the automation log shows nothing for them.",
        2 * DAY,
      ],
      ["reply", "ag_asad", "Thanks Noah. Are the to-dos it misses in the same project as the automation, or in another one?", 2 * DAY - 2 * HOUR],
      [
        "customer",
        "cu_noah",
        "Another one. We made a new project from our template last week, and every miss is in there. Do we need to set the automation up again for it?",
        30 * MINUTE,
      ],
    ],
  },
  {
    id: "tk_1035",
    number: 1035,
    subject: "Invoice needs our VAT number",
    status: "pending",
    priority: "low",
    assignee: { kind: "agent", agentId: "ag_mei" },
    mailboxId: "mb_billing",
    channel: "email",
    chat: null,
    tagIds: [],
    customerId: "cu_marco",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 3 * DAY,
    thread: [
      ["customer", "cu_marco", "Can you reissue invoice AFB-2026-0412 with our company name and VAT number IT01234567890?", 3 * DAY],
      ["event", "ar_billing", "assignedByRule", 3 * DAY],
      ["reply", "ag_mei", "Done, Marco. The new invoice is attached. Anything else?", 3 * DAY - 3 * HOUR],
    ],
  },
  {
    id: "tk_1034",
    number: 1034,
    subject: "How do we add a Priority field?",
    status: "closed",
    priority: "low",
    assignee: { kind: "ai" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_howto"],
    customerId: "cu_tom",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 4 * DAY,
    thread: [
      ["customer", "cu_tom", "Our team wants a Priority on every to-do and card. Where do I set that up?", 4 * DAY],
      [
        "reply",
        "ai",
        "Hi Tom,\n\nOpen **Assistant** in Basecamp's left nav and go to **Custom Fields**. Add a single-select field called Priority, with options like High, Medium and Low. It then shows as a pill on your to-dos and cards, where anyone on the team can set it.\n\nHere's the full guide: Add a custom field.",
        4 * DAY - 10 * MINUTE,
      ],
      ["customer", "cu_tom", "Perfect, thanks.", 4 * DAY - 2 * HOUR],
      ["event", "cu_tom", "rated", 3 * DAY - 1 * HOUR],
    ],
  },
  {
    id: "tk_1033",
    number: 1033,
    subject: "Kanban board stops at 100 cards",
    status: "closed",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_bug"],
    customerId: "cu_ava",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 6 * DAY,
    thread: [
      ["customer", "cu_ava", "Our biggest project has 340 to-dos, but the Kanban board only shows the first 100.", 6 * DAY],
      [
        "reply",
        "ag_asad",
        "Fixed in today's extension update: the board now loads every to-do. Once Chrome has updated the extension, try again and let me know if any are still missing.",
        5 * DAY,
      ],
      ["event", "cu_ava", "rated", 4 * DAY - 6 * HOUR],
    ],
  },
  {
    id: "tk_1032",
    number: 1032,
    subject: "Guest post opportunity on your blog",
    status: "closed",
    priority: "low",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: [],
    customerId: "cu_jake",
    unread: false,
    trashedMsAgo: 6 * DAY,
    createdMsAgo: 7 * DAY,
    thread: [["customer", "cu_jake", "Hi there! We'd love to write a guest post for your blog, with two do-follow links. Interested?", 7 * DAY]],
  },
  {
    id: "tk_1031",
    number: 1031,
    subject: "Testing the contact form, please ignore",
    status: "closed",
    priority: "low",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "widget",
    chat: null,
    tagIds: ["tg_bfcm"],
    customerId: "cu_noah",
    unread: false,
    trashedMsAgo: 28 * DAY,
    createdMsAgo: 29 * DAY,
    thread: [
      ["customer", "cu_noah", "Testing the widget form on our staging site. Please ignore.", 29 * DAY],
      ["reply", "ag_leo", "Got it, Noah. The form works. Closing this one.", 29 * DAY - 2 * HOUR],
    ],
  },
  // Auto-close closed this one after a week in Pending with no answer from Ava.
  {
    id: "tk_1030",
    number: 1030,
    subject: "Kanban columns look squashed on a laptop",
    status: "closed",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_howto"],
    customerId: "cu_ava",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 13 * DAY,
    thread: [
      [
        "customer",
        "cu_ava",
        "Since our team moved to smaller laptops, the columns on our Kanban board look squashed together. Is that a known issue?",
        13 * DAY,
      ],
      [
        "reply",
        "ag_asad",
        "Hi Ava, you can collapse the columns you don't need right now, or lower **Open columns** under **Display**, so the rest get more room. Could you send me a screenshot if it still looks squashed?",
        12 * DAY,
      ],
      ["event", "automation", "autoClosed", 5 * DAY],
    ],
  },
];

function conversationEventFrom(kind: Message["kind"], text: string): ConversationEvent | null {
  if (kind !== "event") {
    return null;
  }
  if (text === "joined" || text === "ended" || text === "rated" || text === "assignedByRule" || text === "autoClosed") {
    return text;
  }
  throw new Error(`Unknown conversation event in the fixtures: ${text}`);
}

/**
 * Files attached to some messages, by message id. Each file name matches a
 * small demo file in public/demo-files, which the mock serves.
 */
const attachmentsByMessage: Record<string, Attachment[]> = {
  tk_1042_m1: [{ id: "at_1", fileName: "console-errors.png", sizeBytes: 45_189, contentType: "image/png", width: 1200, height: 300 }],
  tk_1042_m3: [
    { id: "at_2", fileName: "todo-list-no-pills.png", sizeBytes: 44_604, contentType: "image/png", width: 1200, height: 650 },
    { id: "at_3", fileName: "kanban-spinner.png", sizeBytes: 9_788, contentType: "image/png", width: 1200, height: 600 },
  ],
  tk_1035_m3: [{ id: "at_4", fileName: "invoice-AFB-2026-0412.pdf", sizeBytes: 120_994, contentType: "application/pdf", width: null, height: null }],
  tk_1039_m1: [
    { id: "at_5", fileName: "console-export.log", sizeBytes: 1_017, contentType: "text/plain", width: null, height: null },
    { id: "at_6", fileName: "system-info.txt", sizeBytes: 354, contentType: "text/plain", width: null, height: null },
  ],
};

/** A "rated" event's score and comment. Every "rated" event in the threads needs one in rating-fixtures.ts. */
function ratingFor(messageId: string, event: ConversationEvent | null): SatisfactionRating | null {
  if (event !== "rated") {
    return null;
  }
  const rating = ratingsByMessage[messageId];
  if (!rating) {
    throw new Error(`No rating in rating-fixtures.ts for ${messageId}`);
  }
  return rating;
}
/** The words some events carry, by message id: who a rule assigned the ticket to, or how many days auto-close waited. */
const eventDetailsByMessage: Record<string, string> = {
  tk_1040_m2: myFirstName,
  tk_1035_m2: "Mei",
  tk_1030_m3: "7",
};

/**
 * The signature under a seeded reply: the signed-in agent's own, on email
 * and widget-form tickets. Live chat replies and everyone else's replies have none.
 */
function seededSignature(kind: Message["kind"], authorId: string, channel: TicketChannel): string | null {
  const isMyEmailReply = kind === "reply" && authorId === currentAgentId && channel !== "chat";
  if (!isMyEmailReply) {
    return null;
  }
  const author = agents.find((agent) => agent.id === authorId);
  return fillSignature(profile.signature, { agentName: authorNameFor(authorId), jobTitle: author?.jobTitle ?? "", workspaceName: workspace.name });
}

function buildMessage(ticketId: string, channel: TicketChannel, entry: ThreadEntry, index: number): Message {
  const [kind, authorId, text, msAgo] = entry;
  const event = conversationEventFrom(kind, text);
  let body = text;
  if (event) {
    body = "";
  }
  const id = `${ticketId}_m${index + 1}`;
  return {
    id,
    ticketId,
    kind,
    authorId,
    authorName: authorNameFor(authorId),
    body,
    event,
    eventTicket: null,
    eventDetail: eventDetailsByMessage[id] ?? null,
    createdAt: ago(msAgo),
    attachments: attachmentsByMessage[id] ?? [],
    rating: ratingFor(id, event),
    signature: seededSignature(kind, authorId, channel),
    delivery: null,
    sentBy: null,
    hasOriginalEmail: kind === "customer" && channel === "email",
  };
}

function buildChat(seed: ChatSeed | null): LiveChat | null {
  if (!seed) {
    return null;
  }
  let waitingSince: string | null = null;
  if (seed.waitingMsAgo !== null) {
    waitingSince = ago(seed.waitingMsAgo);
  }
  return { status: seed.status, customerOnline: seed.customerOnline, waitingSince, customerTyping: false };
}

/**
 * The newest message the customer can see, for the ticket's preview line.
 * Internal notes and conversation events never become the preview.
 */
function latestCustomerVisible(messages: Message[]): Message {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const kind = messages[index].kind;
    if (kind === "customer" || kind === "reply") {
      return messages[index];
    }
  }
  return messages[messages.length - 1];
}

/**
 * Snoozed tickets, by ticket id, with how long after the page loads each
 * comes back. Hannah's refund ticket comes back after a minute, so the demo
 * shows a snooze ending.
 */
const snoozeEndsInMs: Record<string, number> = {
  tk_1040: MINUTE,
};

function snoozedUntilFor(ticketId: string): string | null {
  const endsInMs = snoozeEndsInMs[ticketId];
  if (endsInMs === undefined) {
    return null;
  }
  return ago(-endsInMs);
}

function buildTicket(seed: TicketSeed): Ticket {
  const messages: Message[] = seed.thread.map((entry, index) => buildMessage(seed.id, seed.channel, entry, index));
  const latest = latestCustomerVisible(messages);
  const customer = customers.find((c) => c.id === seed.customerId);

  return {
    id: seed.id,
    number: seed.number,
    subject: seed.subject,
    status: seed.status,
    priority: seed.priority,
    assignee: seed.assignee,
    mailboxId: seed.mailboxId,
    channel: seed.channel,
    chat: buildChat(seed.chat),
    snoozedUntil: snoozedUntilFor(seed.id),
    mergedInto: null,
    tagIds: seed.tagIds,
    customerId: seed.customerId,
    customerName: customer ? customer.name : "Unknown customer",
    preview: firstLine(latest.body),
    lastMessageAt: latest.createdAt,
    createdAt: ago(seed.createdMsAgo),
    unread: seed.unread,
    messageCount: messages.length,
    trashedAt: agoOrNull(seed.trashedMsAgo),
    customerEmailConfirmed: seed.channel === "email",
    messages,
  };
}

export function authorNameFor(authorId: string): string {
  if (authorId === "ai") {
    return "AI teammate";
  }
  const rule = automationRules.find((candidate) => candidate.id === authorId);
  if (rule) {
    return rule.name;
  }
  if (authorId === "automation") {
    return "";
  }
  const agent = agents.find((a) => a.id === authorId);
  if (agent) {
    return agent.name;
  }
  const customer = customers.find((c) => c.id === authorId);
  return customer ? customer.name : "Unknown";
}

export const tickets: Ticket[] = ticketSeeds.map(buildTicket);

/**
 * Asad's notifications. Several are about the same ticket, so the bell
 * groups them: Marco's chat, Hannah's refund and Noah's automation ticket each
 * have more than one.
 */
export const notifications: Notification[] = [
  {
    id: "nt_1",
    kind: "customer_message",
    ticketId: "tk_1043",
    title: "Marco Rossi replied",
    body: "Great, thank you. Will our custom fields and saved views stay as they are after switching?",
    createdAt: ago(1 * MINUTE),
    read: false,
  },
  {
    id: "nt_2",
    kind: "chat_started",
    ticketId: "tk_1042",
    title: "Priya Nair started a chat",
    body: "Tags and statuses vanished from our to-dos",
    createdAt: ago(4 * MINUTE),
    read: false,
  },
  {
    id: "nt_3",
    kind: "customer_message",
    ticketId: "tk_1044",
    title: "Kwame Mensah replied",
    body: "I'm not sure, a teammate added it. I'll ask them and get back to you.",
    createdAt: ago(3 * MINUTE),
    read: true,
  },
  {
    id: "nt_4",
    kind: "chat_started",
    ticketId: "tk_1043",
    title: "Marco Rossi started a chat",
    body: "Switching from monthly to yearly",
    createdAt: ago(9 * MINUTE),
    read: true,
  },
  {
    id: "nt_5",
    kind: "customer_message",
    ticketId: "tk_1036",
    title: "Noah Williams replied",
    body: "Another one. We made a new project from our template last week, and every miss is in there. Do we need to set the automation up again for it?",
    createdAt: ago(30 * MINUTE),
    read: false,
  },
  {
    id: "nt_6",
    kind: "mention",
    ticketId: "tk_1040",
    title: "Daniel Ortiz mentioned you",
    body: `It's a duplicate: the account already has Priya's yearly plan, so Hannah's checkout went through as a second subscription. Cancel hers in Stripe and refund the $29. ${myFirstName}, can you do that and reply?`,
    createdAt: ago(2 * HOUR),
    read: false,
  },
  {
    id: "nt_7",
    kind: "ticket_assigned",
    ticketId: "tk_1040",
    title: "Daniel Ortiz assigned you a ticket",
    body: "Refund request: we already had a plan",
    createdAt: ago(3 * HOUR),
    read: true,
  },
  {
    id: "nt_8",
    kind: "ticket_assigned",
    ticketId: "tk_1036",
    title: "Daniel Ortiz assigned you a ticket",
    body: "Automation stopped completing to-dos",
    createdAt: ago(2 * DAY),
    read: true,
  },
];

export const savedReplies: SavedReply[] = [
  {
    id: "sr_teammates",
    name: "Teammates are included",
    body: "Your plan covers everyone in your Basecamp account, with no limit on users. Each teammate installs the extension and signs in with Basecamp once, and **Kanban** and **Assistant** show in their left nav.",
    usageCount: 48,
    trashedAt: null,
  },
  {
    id: "sr_refund",
    name: "Lifetime refund within 30 days",
    body: "You bought the lifetime plan within the last 30 days, so you can refund it yourself: open **Billing** in your Assistant dashboard and click **Request a refund**.",
    usageCount: 21,
    trashedAt: null,
  },
  {
    id: "sr_debug",
    name: "Ask for debug info",
    body: "Could you send us a few details so we can reproduce this?\n\n1. Your browser and the Basecamp page where it happens\n2. The steps that trigger the problem\n3. Any errors from the browser console",
    usageCount: 63,
    trashedAt: null,
  },
  {
    id: "sr_yearly",
    name: "Switch to yearly",
    body: "You can switch to the yearly plan any time from the Billing page in your Assistant dashboard. Yearly is $290, so you get two months free.",
    usageCount: 9,
    trashedAt: null,
  },
  {
    id: "sr_release",
    name: "Fix is in the next update",
    body: "Thanks for reporting this. The fix is in our next extension update, and I'll reply here as soon as it's live in the Chrome Web Store.",
    usageCount: 17,
    trashedAt: null,
  },
  {
    id: "sr_holiday",
    name: "Holiday opening hours",
    body: "Our team is off for the holidays until January 2nd. We'll reply as soon as we're back.",
    usageCount: 31,
    trashedAt: ago(3 * DAY),
  },
];

/** "Beta features" isn't public on the help centre (see helpCentreSettings), so its article only shows to agents. */
export const kbCategories: KbCategory[] = [
  {
    id: "kc_start",
    name: "Getting started",
    slug: "getting-started",
    description: "Install the extension, connect Basecamp and open your first board.",
    icon: "rocket",
    articleCount: 0,
  },
  {
    id: "kc_billing",
    name: "Plans and billing",
    slug: "plans-and-billing",
    description: "Plans, the free trial, invoices and refunds.",
    icon: "cart",
    articleCount: 0,
  },
  {
    id: "kc_fields",
    name: "Custom fields and statuses",
    slug: "custom-fields-and-statuses",
    description: "Tags, statuses and custom fields on to-dos, cards and messages.",
    icon: "form",
    articleCount: 0,
  },
  {
    id: "kc_kanban",
    name: "Kanban and automations",
    slug: "kanban-and-automations",
    description: "Boards, WIP limits and when-then rules.",
    icon: "book",
    articleCount: 0,
  },
  {
    id: "kc_mcp",
    name: "API and MCP",
    slug: "api-and-mcp",
    description: "Connect Claude and other AI agents to your fields, views and automations.",
    icon: "plug",
    articleCount: 0,
  },
  { id: "kc_beta", name: "Beta features", slug: "beta-features", description: "Early features for testers. Not public yet.", icon: "flask", articleCount: 0 },
];

export const kbArticles: KbArticle[] = [
  {
    id: "ka_plans",
    categoryId: "kc_billing",
    title: "Plans and the free trial",
    slug: "plans-and-the-free-trial",
    body: "## One plan for your whole Basecamp\n\nAssistant for Basecamp costs $29 a month or $290 a year for a Basecamp account, with no limit on users. A new teammate costs nothing extra.\n\n## The free trial\n\nEvery account starts with a 7-day free trial, and no card is needed.\n\n## When a trial ends\n\nThe account moves to the free tier. The everyday enhancements keep working; custom fields, Kanban boards, automations and voice notes lock until you subscribe.",
    status: "published",
    position: 3,
    updatedAt: ago(6 * DAY),
    views: 940,
    helpfulVotes: { helpful: 71, notHelpful: 5 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_install",
    categoryId: "kc_start",
    title: "Install the extension and connect Basecamp",
    slug: "install-and-connect-basecamp",
    body: "## Install the extension\n\n1. Open Assistant for Basecamp in the Chrome Web Store and click **Add to Chrome**.\n2. Pin it from Chrome's extensions menu so it's always in reach.\n\n## Connect Basecamp\n\nClick the extension's icon and sign in with your Basecamp account. Then open any Basecamp page: **Assistant** and **Kanban** now show in the left nav.",
    status: "published",
    position: 0,
    updatedAt: ago(20 * DAY),
    views: 4210,
    helpfulVotes: { helpful: 312, notHelpful: 41 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_teammates",
    categoryId: "kc_billing",
    title: "Does every teammate need a plan?",
    slug: "teammates-and-plans",
    body: "No. One plan covers your whole Basecamp account, with no limit on users. Anyone in the account can install the extension and sign in; an admin pays for the plan.",
    status: "published",
    position: 1,
    updatedAt: ago(9 * DAY),
    views: 1880,
    helpfulVotes: { helpful: 188, notHelpful: 12 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_refunds",
    categoryId: "kc_billing",
    title: "Refunds on the lifetime plan",
    slug: "lifetime-plan-refunds",
    body: "You can refund the lifetime plan yourself within 30 days of buying it: open **Billing** in your Assistant dashboard and click **Request a refund**. For anything else, email hello@getassistant.io.",
    status: "published",
    position: 2,
    updatedAt: ago(45 * DAY),
    views: 960,
    helpfulVotes: { helpful: 37, notHelpful: 0 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_accounts",
    categoryId: "kc_billing",
    title: "Using Assistant on more than one Basecamp account",
    slug: "more-than-one-basecamp-account",
    body: "Each Basecamp account is its own workspace in Assistant, with its own plan covering everyone in that account. One sign-in covers every account you belong to, and the extension follows you as you move between them.",
    status: "published",
    position: 4,
    updatedAt: ago(3 * DAY),
    views: 412,
    helpfulVotes: { helpful: 9, notHelpful: 4 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_custom_field",
    categoryId: "kc_fields",
    title: "Add a custom field",
    slug: "add-a-custom-field",
    body: "Open **Assistant** in Basecamp's left nav and go to **Custom Fields**. Add a field and pick its type: single select, multi select, text, number or date. Tags and Status are built in, so they're already there.",
    status: "published",
    position: 1,
    updatedAt: ago(30 * DAY),
    views: 735,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_mcp",
    categoryId: "kc_mcp",
    title: "Connect Claude with MCP",
    slug: "connect-claude-with-mcp",
    body: "Assistant has an MCP server, so Claude and other AI agents can read and change your custom fields, saved views, automations and WIP limits.\n\n1. Open the **MCP** page in your Assistant dashboard and create a token with read or write access.\n2. Add `https://api.getassistant.io/mcp` to your AI client with that token.\n\nMCP is part of the paid plan.",
    status: "published",
    position: 0,
    updatedAt: ago(5 * DAY),
    views: 588,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_automation_log",
    categoryId: "kc_kanban",
    title: "Read an automation's log",
    slug: "read-an-automation-log",
    body: "Draft: waiting for new screenshots.\n\n## Open the log\n\n…",
    status: "draft",
    position: 3,
    updatedAt: ago(1 * DAY),
    views: 0,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_automations",
    categoryId: "kc_kanban",
    title: "Set up your first automation",
    slug: "set-up-your-first-automation",
    body: "Automations are when-then rules for a project. Open **Assistant**, go to **Automations** and add a rule: pick a trigger, like a to-do being completed or a custom field changing, then an action, like setting a field, assigning people, posting a comment or moving a card to a column. Each rule keeps a log of every time it ran.",
    status: "published",
    position: 1,
    updatedAt: ago(14 * DAY),
    views: 1320,
    helpfulVotes: { helpful: 54, notHelpful: 13 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_seats",
    categoryId: "kc_billing",
    title: "Give teammates a seat",
    slug: "give-teammates-a-seat",
    body: "Go to **Seats** in your Assistant dashboard and give each teammate a seat. Teammates without one can't open the Kanban board.",
    status: "published",
    position: 0,
    updatedAt: ago(200 * DAY),
    views: 2950,
    helpfulVotes: { helpful: 120, notHelpful: 30 },
    authorName: "Mei Tanaka",
    trashedAt: ago(12 * DAY),
  },
  {
    id: "ka_missing_pills",
    categoryId: "kc_fields",
    title: "Tags and statuses don't show on a Basecamp page",
    slug: "tags-and-statuses-missing",
    body: [
      "Tags, statuses and custom fields show as pills on to-dos, cards and messages once the extension is signed in. If they're missing on a page, work through these checks in order.",
      "## Check you're signed in",
      "Click the extension's icon in Chrome's toolbar. If it asks you to sign in, sign in with your Basecamp account, then refresh the Basecamp page.",
      "## Check your plan",
      "On the free tier, tags, statuses and field pills stay visible, greyed out and read-only. If they're gone completely, the account isn't connected yet: anyone in the account can connect it by signing in.",
      "## Check the field is on for this project",
      "A custom field only shows in the projects it's turned on for. An admin can check which projects a field is on for in **Assistant**.",
      "## Restart Chrome",
      "Chrome loads the newest version of the extension when it starts again.\n\n1. Quit Chrome from its menu.\n2. Open it again.\n3. Refresh the Basecamp page.",
      "## Still missing?",
      "Send us a screenshot of the page and any errors from the browser console, and we'll look into it.",
    ].join("\n\n"),
    status: "published",
    position: 0,
    updatedAt: ago(2 * DAY),
    views: 2140,
    helpfulVotes: { helpful: 37, notHelpful: 8 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_wip",
    categoryId: "kc_kanban",
    title: "Set a WIP limit on a column",
    slug: "set-a-wip-limit",
    body: "On the Kanban board, click a column's count and set a limit. The limit belongs to that board, so the same column can carry a different limit on another board.",
    status: "published",
    position: 2,
    updatedAt: ago(11 * DAY),
    views: 870,
    helpfulVotes: { helpful: 22, notHelpful: 9 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_kanban_spinner",
    categoryId: "kc_kanban",
    title: "The Kanban page only shows a spinner",
    slug: "kanban-only-shows-a-spinner",
    body: [
      "When the extension can't read a Basecamp page, the Kanban board can't load and only shows a spinner. These two checks find the cause.",
      "## Look for errors in the browser console",
      "Open the Kanban page, right-click anywhere and choose **Inspect**, then open the **Console** tab. An `Uncaught TypeError` from the extension usually means Basecamp changed the page in an update.",
      "![The browser console on a Basecamp page, showing an Uncaught TypeError from the extension's content.js](/demo-files/console-errors.png)",
      "## Restart Chrome",
      "Quit and reopen Chrome so it loads the newest version of the extension, then open the Kanban page again. When Basecamp changes a page, we fix the extension in an update.",
      "![The Kanban page in Basecamp with a spinner where the board should be](/demo-files/kanban-spinner.png)",
      "If the board still only shows a spinner, send us a screenshot of the console and we'll take a look.",
    ].join("\n\n"),
    status: "published",
    position: 0,
    updatedAt: ago(4 * DAY),
    views: 1460,
    helpfulVotes: { helpful: 3, notHelpful: 1 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_beta_testing",
    categoryId: "kc_beta",
    title: "Testing features before they ship",
    slug: "testing-features-before-they-ship",
    body: "Articles here cover features we're still testing with a few teams. They can change before release. Reply to any of our support emails if you'd like to test one.",
    status: "published",
    position: 0,
    updatedAt: ago(6 * DAY),
    views: 54,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: me.agentName,
    trashedAt: null,
  },
];

for (const category of kbCategories) {
  category.articleCount = kbArticles.filter((a) => a.categoryId === category.id).length;
}

export const aiSettings: AiSettings = {
  enabled: true,
  provider: "anthropic",
  keyHint: "x7Qa",
  model: "claude-sonnet-5-5",
  mode: "resolve_simple",
  useKnowledgeBase: true,
  dailyCallLimit: DEFAULT_AI_DAILY_CALL_LIMIT,
  handoffMessage: "I've passed this to a teammate, who will reply here soon.",
  hostProvidesModel: false,
};

/**
 * The example's shop, connected so the ticket sidebar shows each customer's
 * Assistant for Basecamp plan (store-fixtures.ts). The real Assistant for Basecamp
 * bills through Stripe; the demo shows its plans through Elegant Support's FluentCart card.
 */
export const fluentCartSettings: FluentCartSettings = {
  connected: true,
  storeUrl: "https://getassistant.io",
  username: "helpdesk",
  licenceActions: false,
};

export const apiKeys: ApiKey[] = [
  { id: "key_zapier", name: "Zapier", prefix: "es_live_4f2a", createdAt: ago(80 * DAY), lastUsedAt: ago(2 * HOUR) },
  { id: "key_status", name: "Status page sync", prefix: "es_live_91cd", createdAt: ago(20 * DAY), lastUsedAt: null },
];

export const mcpConnections: McpConnection[] = [
  { id: "mcp_claude", clientName: "Claude", agentName: me.agentName, connectedAt: ago(10 * DAY), lastUsedAt: ago(30 * MINUTE) },
  { id: "mcp_codex", clientName: "Codex", agentName: "Mei Tanaka", connectedAt: ago(4 * DAY), lastUsedAt: ago(1 * DAY) },
];

export const widgetSettings: StoredWidgetSettings = {
  enabled: true,
  embedKey: "wk_assistant_7f3a9c",
  allowedDomains: ["getassistant.io", "app.getassistant.io"],
  layout: "tabs",
  position: "right",
  launcherLabel: "Help",
  welcomeMessage: "Hi! Ask a question or send us a message.",
  articleSuggestions: true,
  aiAnswers: true,
  nameField: "optional",
  subjectField: "hidden",
  attachments: true,
  spamProtection: true,
  liveChat: true,
  aiFirstResponder: true,
};

/** Where the widget was seen: both websites it may show on, and one that still has to be allowed. */
export const widgetSites: Omit<WidgetSite, "allowed">[] = [
  { hostname: "getassistant.io", lastSeenAt: ago(2 * HOUR) },
  { hostname: "app.getassistant.io", lastSeenAt: ago(5 * HOUR) },
  { hostname: "help.getassistant.io", lastSeenAt: ago(1 * DAY) },
];

/** The help centre's address isn't seeded: the mock works it out (see help-centre.ts). */
export const helpCentreSettings: HelpCentreSettingsInput = {
  enabled: true,
  title: `${me.workspaceName} Help Centre`,
  intro: "Guides and answers for Assistant for Basecamp, from the team that builds it.",
  publicCategoryIds: ["kc_start", "kc_billing", "kc_fields", "kc_kanban", "kc_mcp"],
  contactUs: true,
};

// ---------- Setup checklist ----------

/** Asad set the workspace up long ago and hid the setup checklist. */
export const setupChecklistHiddenBy: string[] = [currentAgentId];
