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
 * Example data for the dummy frontend: a small WordPress plugin company,
 * "Elegant Products", answering support for its products. Timestamps are
 * relative to page load so the inbox always looks current.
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
    jobTitle: "Head of support",
    teamIds: ["tm_billing"],
    stats: { avgFirstResponseMinutes: 18, chatsHandled: 42 },
    trashedAt: null,
  },
  {
    id: "ag_daniel",
    name: "Daniel Ortiz",
    email: "daniel@elegantproducts.ai",
    roleId: "admin",
    status: "active",
    availability: "online",
    avatarUrl: "/demo-files/avatars/daniel-ortiz.png",
    jobTitle: "Support engineer",
    teamIds: ["tm_plugins", "tm_billing"],
    stats: { avgFirstResponseMinutes: 9, chatsHandled: 87 },
    trashedAt: null,
  },
  {
    id: "ag_mei",
    name: "Mei Tanaka",
    email: "mei@elegantproducts.ai",
    roleId: "agent",
    status: "active",
    availability: "away",
    avatarUrl: "/demo-files/avatars/mei-tanaka.png",
    jobTitle: "Plugin specialist",
    teamIds: ["tm_plugins"],
    stats: { avgFirstResponseMinutes: 12, chatsHandled: 63 },
    trashedAt: null,
  },
  {
    id: "ag_jonas",
    name: "Jonas Berg",
    email: "jonas@elegantproducts.ai",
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
    email: "leo@elegantproducts.ai",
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
    id: "tm_plugins",
    name: "Plugin support",
    description: "Setup, bugs and conflicts in ElegantForms and ElegantCheckout.",
    memberIds: ["ag_daniel", "ag_mei"],
    trashedAt: null,
  },
  {
    id: "tm_billing",
    name: "Billing",
    description: "Licences, renewals, refunds and invoices.",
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
  signature: "**{agent.name}**  \n{agent.jobTitle}, {workspace.name}\n\nAnswers to most questions are in our [help centre](https://help.elegantproducts.ai).",
  pendingEmail: null,
  password: null,
};

/**
 * The demo install's inbound domain, its own, as on any self-hosted install: Email
 * Routing on it sends the mailboxes' forwarded mail to the Worker.
 */
export const inboundEmailDomain = "inbound.elegantproducts.ai";

/**
 * The cloud's real MCP address. The real Worker answers with its own origin; the demo
 * shows this one instead, so a screenshot or the live demo never shows localhost or the
 * demo's host, which serves no MCP, and a visitor who copies it gets an address that works.
 */
export const mcpServerUrl = "https://app.elegantsupport.ai/mcp";

export const mailboxes: Mailbox[] = [
  {
    id: "mb_support",
    name: "Support",
    supportAddress: "support@elegantproducts.ai",
    forwardingAddress: "support@inbound.elegantproducts.ai",
    forwardingVerified: true,
    supportAddressConfirmed: true,
    outboundStatus: "verified",
  },
  {
    id: "mb_billing",
    name: "Billing",
    supportAddress: "billing@elegantproducts.ai",
    forwardingAddress: "billing@inbound.elegantproducts.ai",
    forwardingVerified: true,
    supportAddressConfirmed: true,
    outboundStatus: "verified",
  },
];

export const tags: Tag[] = [
  { id: "tg_bug", name: "Bug", color: "claret", trashedAt: null },
  { id: "tg_licence", name: "Licence", color: "amber", trashedAt: null },
  { id: "tg_refund", name: "Refund", color: "violet", trashedAt: null },
  { id: "tg_feature", name: "Feature request", color: "blue", trashedAt: null },
  { id: "tg_woo", name: "WooCommerce", color: "green", trashedAt: null },
  { id: "tg_howto", name: "How-to", color: "slate", trashedAt: null },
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

/** During the demo, Ava replies to her closed CSV export ticket, which reopens it (see live-chat.ts). */
export const closedTicketFollowUp = {
  ticketId: "tk_1033",
  body: "I updated to 4.1.1, but the export still stops at 1,000 rows on our biggest form. The smaller forms export in full now.",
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
    subject: "Do new teammates cost extra on Assistant for Basecamp?",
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
        "Hi,\n\nWe pay yearly for Assistant for Basecamp. Two freelancers join our Basecamp next week. Do we need to add seats for them, or does our plan already cover them?\n\nThanks,\nPriya",
        4 * MINUTE,
      ],
    ],
  },
  {
    id: "tk_1044",
    number: 1044,
    subject: "Apple Pay button missing in Safari",
    status: "pending",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "ended", customerOnline: false, waitingMsAgo: null },
    tagIds: ["tg_woo"],
    customerId: "cu_kwame",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 7 * MINUTE,
    thread: [
      ["customer", "cu_kwame", "The Apple Pay button doesn't show on our checkout in Safari. Google Pay works fine in Chrome.", 7 * MINUTE],
      ["event", "ag_asad", "joined", 6 * MINUTE],
      [
        "reply",
        "ag_asad",
        "Hi Kwame. Apple Pay only shows once your domain is verified with Stripe. Could you open ElegantCheckout → Payments → Apple Pay and check whether your domain is listed?",
        5 * MINUTE,
      ],
      ["customer", "cu_kwame", "It isn't. Our developer will need to add it, so I'll get back to you.", 3 * MINUTE],
      ["reply", "ag_asad", "No problem. I'll keep this open, and you can reply to the email copy of this chat when you're ready.", 150_000],
      ["event", "ag_asad", "ended", 2 * MINUTE],
      ["event", "cu_kwame", "rated", 100_000],
    ],
  },
  {
    id: "tk_1043",
    number: 1043,
    subject: "Renewal price after my licence expired",
    status: "open",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_billing",
    channel: "chat",
    chat: { status: "active", customerOnline: true, waitingMsAgo: null },
    tagIds: ["tg_licence"],
    customerId: "cu_marco",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 9 * MINUTE,
    thread: [
      [
        "customer",
        "cu_marco",
        "Hi, my ElegantForms Pro licence expired last week. Can I still renew at the renewal price, or do I need to buy a new licence?",
        9 * MINUTE,
      ],
      ["reply", "ai", "Renewal pricing depends on when the licence expired, so I'll bring in someone from the team to check your account.", 8 * MINUTE],
      ["event", "ag_asad", "joined", 7 * MINUTE],
      [
        "reply",
        "ag_asad",
        `Hi Marco, ${myFirstName} here. You're still inside the 30-day grace period, so the renewal price applies. I'm sending you a renewal link now.`,
        6 * MINUTE,
      ],
      ["customer", "cu_marco", "Great, thank you. Will my forms and settings stay as they are after renewing?", 1 * MINUTE],
    ],
  },
  {
    id: "tk_1042",
    number: 1042,
    subject: "Checkout button stays greyed out after the 3.2 update",
    status: "open",
    priority: "urgent",
    assignee: { kind: "none" },
    mailboxId: "mb_support",
    channel: "chat",
    chat: { status: "waiting", customerOnline: true, waitingMsAgo: 3 * MINUTE },
    tagIds: ["tg_bug", "tg_woo"],
    customerId: "cu_priya",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 14 * MINUTE,
    thread: [
      [
        "customer",
        "cu_priya",
        "Hi team,\n\nSince updating ElegantCheckout to 3.2 this morning, the Place order button stays greyed out on our store. Nobody can check out. We're on WooCommerce 9.4 and PHP 8.3.\n\nThe console shows: `Uncaught TypeError: Cannot read properties of undefined (reading 'gateway')`.\n\nCan you help urgently? We're losing orders.",
        14 * MINUTE,
      ],
      [
        "reply",
        "ai",
        "That error usually comes from a cached copy of the old checkout script. Could you clear your site cache and any CDN cache, then try again?",
        13 * MINUTE,
      ],
      ["customer", "cu_priya", "Cleared both, it's still greyed out. Can I talk to a person, please?", 4 * MINUTE],
      ["reply", "ai", "I've passed this to a teammate, who will reply here soon.", 3 * MINUTE],
    ],
  },
  {
    id: "tk_1041",
    number: 1041,
    subject: "Licence won't activate on staging site",
    status: "open",
    priority: "normal",
    assignee: { kind: "ai" },
    mailboxId: "mb_support",
    channel: "widget",
    chat: null,
    tagIds: ["tg_licence"],
    customerId: "cu_ava",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 38 * MINUTE,
    thread: [
      [
        "customer",
        "cu_ava",
        "Hello, I'm trying to activate our Agency licence on staging.divigallery.com and it says the activation limit is reached. We only use 9 of our 25 sites. Is staging counted?",
        38 * MINUTE,
      ],
      [
        "reply",
        "ai",
        "Hi Ava,\n\nStaging and local sites don't count toward your limit when their address contains `staging`, `dev` or `.local`. The message you saw means the licence was still linked to an old site. I've cleared that link, so activation should work now.\n\nIf it still fails, reply here and a teammate will take a look.",
        31 * MINUTE,
      ],
      ["customer", "cu_ava", "That worked, thank you! Quick one: does the same apply to our *.wpengine.com preview URLs?", 12 * MINUTE],
    ],
  },
  {
    id: "tk_1040",
    number: 1040,
    subject: "Refund request: bought the wrong plan",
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
        "Hi, I bought ElegantForms Pro Personal but I actually need it for two client sites. Can I get a refund and buy Business instead? Order #88213.",
        3 * HOUR,
      ],
      ["event", "ar_refunds", "assignedByRule", 3 * HOUR],
      [
        "note",
        "ag_daniel",
        `Within 14 days, so she qualifies. Easier to upgrade and charge the difference than refund and rebuy. ${myFirstName}, can you offer that?`,
        2 * HOUR,
      ],
    ],
  },
  {
    id: "tk_1039",
    number: 1039,
    subject: "PHP 8.3 deprecation warnings in the form builder",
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
        "We see a wall of `Deprecated: Creation of dynamic property` warnings when WP_DEBUG is on. Forms still work, but our client's debug log grows by 40 MB a day.",
        5 * HOUR,
      ],
      [
        "reply",
        "ag_mei",
        "Thanks Tom. I can reproduce it on PHP 8.3. It's in the field-renderer class and the fix is going into 4.1.2. In the meantime you can set `WP_DEBUG_LOG` to false on production. I'll update you when the release is out.",
        4 * HOUR,
      ],
      ["customer", "cu_tom", "Great, thanks. Any ETA for 4.1.2?", 1 * HOUR],
    ],
  },
  {
    id: "tk_1038",
    number: 1038,
    subject: "Can forms send entries to HubSpot?",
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
      ["customer", "cu_lucia", "Hola! Before I buy: can ElegantForms send each entry to HubSpot as a new contact? I couldn't find it in the docs.", 7 * HOUR],
    ],
  },
  {
    id: "tk_1037",
    number: 1037,
    subject: "Multisite: licence per subsite or per network?",
    status: "pending",
    priority: "normal",
    assignee: { kind: "agent", agentId: "ag_daniel" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_licence", "tg_howto"],
    customerId: "cu_kwame",
    unread: false,
    trashedMsAgo: null,
    createdMsAgo: 1 * DAY,
    thread: [
      ["customer", "cu_kwame", "We host 40 client sites on one multisite network. Does each subsite need its own activation?", 1 * DAY],
      [
        "reply",
        "ag_daniel",
        "Hi Kwame, one activation on the network covers every subsite. Network-activate the plugin, then enter the key under Network Admin → ElegantCheckout → Licence. Let me know once it's done and I'll confirm on our side.",
        22 * HOUR,
      ],
    ],
  },
  {
    id: "tk_1036",
    number: 1036,
    subject: "Stripe payments failing with 3D Secure cards",
    status: "open",
    priority: "high",
    assignee: { kind: "agent", agentId: "ag_asad" },
    mailboxId: "mb_support",
    channel: "email",
    chat: null,
    tagIds: ["tg_bug", "tg_woo"],
    customerId: "cu_noah",
    unread: true,
    trashedMsAgo: null,
    createdMsAgo: 2 * DAY,
    thread: [
      [
        "customer",
        "cu_noah",
        "Customers with 3D Secure cards get stuck on a spinner after the bank's popup closes. Payment shows as incomplete in Stripe.",
        2 * DAY,
      ],
      ["reply", "ag_asad", "Thanks Noah. Which payment method setting are you using: Payment Element or Card Element?", 2 * DAY - 2 * HOUR],
      ["customer", "cu_noah", "Card Element. Switching to Payment Element fixes it, but we'd lose the custom styling.", 30 * MINUTE],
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
      ["customer", "cu_marco", "Can you reissue invoice EP-2026-0412 with our VAT number IT01234567890?", 3 * DAY],
      ["event", "ar_billing", "assignedByRule", 3 * DAY],
      ["reply", "ag_mei", "Done, Marco. The new invoice is attached. Anything else?", 3 * DAY - 3 * HOUR],
    ],
  },
  {
    id: "tk_1034",
    number: 1034,
    subject: "How do I translate the error messages?",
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
      ["customer", "cu_tom", "Our client needs the validation messages in German. Where do I change them?", 4 * DAY],
      [
        "reply",
        "ai",
        "Hi Tom,\n\nElegantForms ships with German translations. Set the site language to Deutsch under Settings → General and the messages switch automatically. To change a single message, go to Form → Settings → Messages.\n\nHere's the full guide: Translating ElegantForms.",
        4 * DAY - 10 * MINUTE,
      ],
      ["customer", "cu_tom", "Perfect, thanks.", 4 * DAY - 2 * HOUR],
      ["event", "cu_tom", "rated", 3 * DAY - 1 * HOUR],
    ],
  },
  {
    id: "tk_1033",
    number: 1033,
    subject: "Export entries to CSV cuts off at 1,000 rows",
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
      ["customer", "cu_ava", "Exporting 4,300 entries gives me a CSV with exactly 1,000 rows.", 6 * DAY],
      ["reply", "ag_asad", "Fixed in 4.1.1: exports now run in batches. Update and try again, and let me know if it's still short.", 5 * DAY],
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
    subject: "Form fields look squashed after switching themes",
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
      ["customer", "cu_ava", "Since we switched to the Astra theme, the fields on our booking form look squashed together. Is that a known issue?", 13 * DAY],
      [
        "reply",
        "ag_asad",
        "Hi Ava, the theme's own form styles are probably overriding ours. Could you send me the page's address so I can check which rule wins?",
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
  tk_1042_m1: [{ id: "at_1", fileName: "checkout-console.png", sizeBytes: 80_867, contentType: "image/png", width: 1200, height: 300 }],
  tk_1042_m3: [
    { id: "at_2", fileName: "checkout-greyed-out.jpg", sizeBytes: 55_397, contentType: "image/jpeg", width: 1200, height: 650 },
    { id: "at_3", fileName: "cache-settings.png", sizeBytes: 69_171, contentType: "image/png", width: 1200, height: 600 },
  ],
  tk_1035_m3: [{ id: "at_4", fileName: "invoice-EP-2026-0412.pdf", sizeBytes: 49_615, contentType: "application/pdf", width: null, height: null }],
  tk_1039_m1: [
    { id: "at_5", fileName: "debug.log", sizeBytes: 2_880, contentType: "text/plain", width: null, height: null },
    { id: "at_6", fileName: "site-health-info.zip", sizeBytes: 513, contentType: "application/zip", width: null, height: null },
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
 * groups them: Marco's chat, Hannah's refund and Noah's Stripe ticket each
 * have more than one.
 */
export const notifications: Notification[] = [
  {
    id: "nt_1",
    kind: "customer_message",
    ticketId: "tk_1043",
    title: "Marco Rossi replied",
    body: "Great, thank you. Will my forms and settings stay as they are after renewing?",
    createdAt: ago(1 * MINUTE),
    read: false,
  },
  {
    id: "nt_2",
    kind: "chat_started",
    ticketId: "tk_1042",
    title: "Priya Nair started a chat",
    body: "Checkout button stays greyed out after the 3.2 update",
    createdAt: ago(4 * MINUTE),
    read: false,
  },
  {
    id: "nt_3",
    kind: "customer_message",
    ticketId: "tk_1044",
    title: "Kwame Mensah replied",
    body: "It isn't. Our developer will need to add it, so I'll get back to you.",
    createdAt: ago(3 * MINUTE),
    read: true,
  },
  {
    id: "nt_4",
    kind: "chat_started",
    ticketId: "tk_1043",
    title: "Marco Rossi started a chat",
    body: "Renewal price after my licence expired",
    createdAt: ago(9 * MINUTE),
    read: true,
  },
  {
    id: "nt_5",
    kind: "customer_message",
    ticketId: "tk_1036",
    title: "Noah Williams replied",
    body: "Card Element. Switching to Payment Element fixes it, but we'd lose the custom styling.",
    createdAt: ago(30 * MINUTE),
    read: false,
  },
  {
    id: "nt_6",
    kind: "mention",
    ticketId: "tk_1040",
    title: "Daniel Ortiz mentioned you",
    body: `Within 14 days, so she qualifies. Easier to upgrade and charge the difference than refund and rebuy. ${myFirstName}, can you offer that?`,
    createdAt: ago(2 * HOUR),
    read: false,
  },
  {
    id: "nt_7",
    kind: "ticket_assigned",
    ticketId: "tk_1040",
    title: "Daniel Ortiz assigned you a ticket",
    body: "Refund request: bought the wrong plan",
    createdAt: ago(3 * HOUR),
    read: true,
  },
  {
    id: "nt_8",
    kind: "ticket_assigned",
    ticketId: "tk_1036",
    title: "Daniel Ortiz assigned you a ticket",
    body: "Stripe payments failing with 3D Secure cards",
    createdAt: ago(2 * DAY),
    read: true,
  },
];

export const savedReplies: SavedReply[] = [
  {
    id: "sr_staging",
    name: "Staging sites don't count",
    body: "Staging and local sites don't count toward your licence limit when their address contains `staging`, `dev` or `.local`. If activation still fails, deactivate the old site under Account → Licences and try again.",
    usageCount: 48,
    trashedAt: null,
  },
  {
    id: "sr_refund",
    name: "Refund within 14 days",
    body: "You're within our 14-day refund window, so I've started the refund. It usually reaches your card in 5–10 business days.",
    usageCount: 21,
    trashedAt: null,
  },
  {
    id: "sr_debug",
    name: "Ask for debug info",
    body: "Could you send us a few details so we can reproduce this?\n\n1. WordPress, PHP and plugin versions\n2. The steps that trigger the problem\n3. Any errors from the browser console or debug.log",
    usageCount: 63,
    trashedAt: null,
  },
  {
    id: "sr_upgrade",
    name: "Upgrade instead of refund",
    body: "Instead of a refund, I can upgrade your licence and you only pay the difference. Want me to do that?",
    usageCount: 9,
    trashedAt: null,
  },
  {
    id: "sr_release",
    name: "Fix is in the next release",
    body: "Thanks for reporting this. The fix is in our next release, and I'll reply here as soon as it's out.",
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
    description: "Install, activate and set up your first form or checkout.",
    icon: "rocket",
    articleCount: 0,
  },
  {
    id: "kc_licence",
    name: "Licences and billing",
    slug: "licences-and-billing",
    description: "Activations, renewals, upgrades and refunds.",
    icon: "key",
    articleCount: 0,
  },
  { id: "kc_forms", name: "ElegantForms", slug: "elegantforms", description: "Building forms, notifications and entries.", icon: "form", articleCount: 0 },
  {
    id: "kc_checkout",
    name: "ElegantCheckout",
    slug: "elegantcheckout",
    description: "Payment gateways, WooCommerce and checkout pages.",
    icon: "cart",
    articleCount: 0,
  },
  {
    id: "kc_afb",
    name: "Assistant for Basecamp",
    slug: "assistant-for-basecamp",
    description: "Custom fields, Kanban boards and automations inside Basecamp.",
    icon: "plug",
    articleCount: 0,
  },
  { id: "kc_beta", name: "Beta features", slug: "beta-features", description: "Early features for testers. Not public yet.", icon: "flask", articleCount: 0 },
];

export const kbArticles: KbArticle[] = [
  {
    id: "ka_afb_plans",
    categoryId: "kc_afb",
    title: "Assistant for Basecamp plans and the free trial",
    slug: "assistant-for-basecamp-plans",
    body: "## One plan for your whole Basecamp\n\nAssistant for Basecamp costs $29 a month or $290 a year for a Basecamp account, with no limit on users. A new teammate costs nothing extra.\n\n## The free trial\n\nEvery account starts with a 7-day free trial, and no card is needed.\n\n## When a trial ends\n\nThe account moves to the free tier. The everyday enhancements keep working; custom fields, Kanban boards, automations and voice notes lock until you subscribe.",
    status: "published",
    updatedAt: ago(6 * DAY),
    views: 940,
    helpfulVotes: { helpful: 71, notHelpful: 5 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_install",
    categoryId: "kc_start",
    title: "Install and activate ElegantForms",
    slug: "install-and-activate-elegantforms",
    body: "## Install the plugin\n\n1. Download the zip from your account.\n2. In WordPress, go to **Plugins → Add New → Upload Plugin**.\n3. Activate it.\n\n## Activate your licence\n\nGo to **ElegantForms → Licence**, paste your key and click **Activate**.",
    status: "published",
    updatedAt: ago(20 * DAY),
    views: 4210,
    helpfulVotes: { helpful: 312, notHelpful: 41 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_staging",
    categoryId: "kc_licence",
    title: "Do staging sites count toward my licence?",
    slug: "staging-sites-and-licence-limits",
    body: "No. Sites whose address contains `staging`, `dev`, `test` or ends in `.local` don't count toward your limit.",
    status: "published",
    updatedAt: ago(9 * DAY),
    views: 1880,
    helpfulVotes: { helpful: 188, notHelpful: 12 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_refunds",
    categoryId: "kc_licence",
    title: "Refund policy",
    slug: "refund-policy",
    body: "We refund any purchase within 14 days, no questions asked. Email billing@elegantproducts.ai with your order number.",
    status: "published",
    updatedAt: ago(45 * DAY),
    views: 960,
    helpfulVotes: { helpful: 37, notHelpful: 0 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_multisite",
    categoryId: "kc_licence",
    title: "Using our plugins on WordPress multisite",
    slug: "multisite",
    body: "One network activation covers every subsite. Network-activate the plugin, then enter your key under **Network Admin → ElegantForms → Licence** (or **ElegantCheckout → Licence**).",
    status: "published",
    updatedAt: ago(3 * DAY),
    views: 412,
    helpfulVotes: { helpful: 9, notHelpful: 4 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_translate",
    categoryId: "kc_forms",
    title: "Translating ElegantForms",
    slug: "translating-elegantforms",
    body: "ElegantForms ships with translations for 18 languages. To change a single message, open the form and go to **Settings → Messages**.",
    status: "published",
    updatedAt: ago(30 * DAY),
    views: 735,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_export",
    categoryId: "kc_forms",
    title: "Export entries to CSV",
    slug: "export-entries-csv",
    body: "Go to **Entries**, choose a form, then click **Export**. Large exports run in the background and you get an email when they're ready.",
    status: "published",
    updatedAt: ago(5 * DAY),
    views: 588,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_hubspot",
    categoryId: "kc_forms",
    title: "Send form entries to HubSpot",
    slug: "send-entries-to-hubspot",
    body: "Draft: waiting for the 4.2 release.\n\n## Connect HubSpot\n\n…",
    status: "draft",
    updatedAt: ago(1 * DAY),
    views: 0,
    helpfulVotes: { helpful: 0, notHelpful: 0 },
    authorName: me.agentName,
    trashedAt: null,
  },
  {
    id: "ka_stripe",
    categoryId: "kc_checkout",
    title: "Set up Stripe payments",
    slug: "set-up-stripe",
    body: "Connect your Stripe account under **ElegantCheckout → Payments**. We recommend the Payment Element, which handles 3D Secure automatically.",
    status: "published",
    updatedAt: ago(14 * DAY),
    views: 1320,
    helpfulVotes: { helpful: 54, notHelpful: 13 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_forms3",
    categoryId: "kc_start",
    title: "Upgrading from ElegantForms 3.x",
    slug: "upgrading-from-elegantforms-3",
    body: "Version 4 moved every form to the new builder. Back up your site, update the plugin, then open each form once so it converts.",
    status: "published",
    updatedAt: ago(200 * DAY),
    views: 2950,
    helpfulVotes: { helpful: 120, notHelpful: 30 },
    authorName: "Mei Tanaka",
    trashedAt: ago(12 * DAY),
  },
  {
    id: "ka_emails",
    categoryId: "kc_forms",
    title: "Form notification emails aren't arriving",
    slug: "notification-emails-not-arriving",
    body: [
      "Most missing notifications come down to how your site sends email, not to ElegantForms. Work through these checks in order.",
      "## Check the notification is turned on",
      "Open the form and go to **Settings → Notifications**. Make sure the notification is switched on and that **Send to** holds the right address. If you use a field value like `{field:email}`, test with a real submission.",
      "## Look in your spam folder",
      "Notifications sent from your own domain without authentication often land in spam. Mark one as **Not spam** so future ones arrive, then fix sending with the steps below.",
      "## Send through an SMTP plugin",
      "WordPress sends email through your web host by default, and many hosts block or limit it. Install an SMTP plugin and connect it to a sending service such as Postmark, Mailgun or Amazon SES.\n\n1. Install and activate the SMTP plugin.\n2. Enter your sending service's details.\n3. Send a test email from the plugin's settings.",
      "## Check the email log",
      "ElegantForms keeps a log of every notification it tries to send under **ElegantForms → Tools → Email log**. A **Failed** entry shows the error your server returned, which tells you what to fix.",
      "## Still not arriving?",
      "Send us the newest entry from the email log and the name of your SMTP plugin, and we'll look into it.",
    ].join("\n\n"),
    status: "published",
    updatedAt: ago(2 * DAY),
    views: 2140,
    helpfulVotes: { helpful: 37, notHelpful: 8 },
    authorName: "Mei Tanaka",
    trashedAt: null,
  },
  {
    id: "ka_paypal",
    categoryId: "kc_checkout",
    title: "Accept PayPal payments",
    slug: "accept-paypal-payments",
    body: "Go to **ElegantCheckout → Payments → PayPal** and click **Connect PayPal**. Sign in to your PayPal business account and approve the connection. Test it in sandbox mode before you go live.",
    status: "published",
    updatedAt: ago(11 * DAY),
    views: 870,
    helpfulVotes: { helpful: 22, notHelpful: 9 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_place_order",
    categoryId: "kc_checkout",
    title: "The Place order button stays greyed out",
    slug: "place-order-button-greyed-out",
    body: [
      "When ElegantCheckout can't read your payment gateway's settings, it turns off **Place order** so nobody pays into a broken checkout. These two checks find the cause.",
      "## Look for errors in the browser console",
      "Open the checkout page, right-click anywhere and choose **Inspect**, then open the **Console** tab. A line saying the payment gateway config is missing means a cached copy of an old checkout script is still loading.",
      "![The browser console on the checkout page, showing an Uncaught TypeError from elegantcheckout.min.js and the warning that the payment gateway config is missing](/demo-files/checkout-console.png)",
      "## Clear the checkout cache",
      "Go to **ElegantCheckout → Settings → Performance** and click **Clear checkout cache**. If your site sits behind Cloudflare, keep **Purge Cloudflare on save** on, then click **Save changes**.",
      "![The Performance tab of ElegantCheckout settings, with the Clear checkout cache button and the Purge Cloudflare on save option](/demo-files/cache-settings.png)",
      "Reload the checkout page. If **Place order** is still greyed out, send us a screenshot of the console and we'll take a look.",
    ].join("\n\n"),
    status: "published",
    updatedAt: ago(4 * DAY),
    views: 1460,
    helpfulVotes: { helpful: 3, notHelpful: 1 },
    authorName: "Daniel Ortiz",
    trashedAt: null,
  },
  {
    id: "ka_ai_builder",
    categoryId: "kc_beta",
    title: "Try the AI form builder",
    slug: "try-the-ai-form-builder",
    body: "Describe the form you need and the AI form builder drafts its fields. Turn it on under **ElegantForms → Settings → Beta**.",
    status: "published",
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

/** The example's own shop, connected so the ticket sidebar shows each customer's purchases (store-fixtures.ts). */
export const fluentCartSettings: FluentCartSettings = {
  connected: true,
  storeUrl: "https://elegantproducts.ai",
  username: "helpdesk",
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
  embedKey: "wk_elegant_7f3a9c",
  allowedDomains: ["elegantproducts.ai", "docs.elegantproducts.ai"],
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
  chatEmail: "required",
};

/** The help centre's address isn't seeded: the mock works it out (see help-centre.ts). */
export const helpCentreSettings: HelpCentreSettingsInput = {
  enabled: true,
  title: `${me.workspaceName} Help Centre`,
  intro: "Guides and answers for ElegantForms, ElegantCheckout and Assistant for Basecamp, from the team that builds them.",
  publicCategoryIds: ["kc_start", "kc_licence", "kc_forms", "kc_checkout", "kc_afb"],
  contactUs: true,
};

// ---------- Setup checklist ----------

/** Asad set the workspace up long ago and hid the setup checklist. */
export const setupChecklistHiddenBy: string[] = [currentAgentId];
