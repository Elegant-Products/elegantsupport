import { BUILT_IN_ROLES } from "../../src/shared/roles";
import type { Message, Ticket } from "../../src/shared/types";
import * as data from "../../src/web/api/mock/fixtures";
import { autoClose, automationRules, businessHours, lastRoundRobinAgents } from "../../src/web/api/mock/automation-fixtures";
import { satisfactionSettings } from "../../src/web/api/mock/rating-fixtures";
import { hashPassword } from "../../src/worker/auth/passwords";
import { hashToken, randomToken } from "../../src/worker/auth/tokens";
import * as schema from "../../src/worker/db/schema";
import { attachmentStorageKey } from "../../src/worker/lib/storage-keys";

/**
 * The mock's "Assistant for Basecamp" example data as database rows, so the real backend shows
 * the same demo as the mock. Times stay relative to now, like the mock's.
 *
 * The account links use the mock's readable demo tokens, so /dev/account opens the
 * same states on the real backend: Jonas's invite (inv_jonas), Leo's used one
 * (inv_used), Asad's reset link (rst_demo, for an hour after seeding) and Daniel's
 * expired one (rst_expired). Priya's invite needs a second workspace, so it stays mock-only.
 *
 * Webhooks are seeded by webhook-rows.ts.
 * Whoever builds that area moves its fixtures where this file can read them.
 */

type Insert<Table extends { $inferInsert: unknown }> = Table["$inferInsert"];

export interface DemoRows {
  workspaces: Insert<typeof schema.workspaces>[];
  roles: Insert<typeof schema.roles>[];
  users: Insert<typeof schema.users>[];
  agents: Insert<typeof schema.agents>[];
  teams: Insert<typeof schema.teams>[];
  teamMembers: Insert<typeof schema.teamMembers>[];
  mailboxes: Insert<typeof schema.mailboxes>[];
  tags: Insert<typeof schema.tags>[];
  customers: Insert<typeof schema.customers>[];
  tickets: Insert<typeof schema.tickets>[];
  ticketTags: Insert<typeof schema.ticketTags>[];
  messages: Insert<typeof schema.messages>[];
  attachments: Insert<typeof schema.attachments>[];
  notifications: Insert<typeof schema.notifications>[];
  savedReplies: Insert<typeof schema.savedReplies>[];
  kbCategories: Insert<typeof schema.kbCategories>[];
  kbArticles: Insert<typeof schema.kbArticles>[];
  workspaceSettings: Insert<typeof schema.workspaceSettings>[];
  automationRules: Insert<typeof schema.automationRules>[];
  automationRoundRobin: Insert<typeof schema.automationRoundRobin>[];
  apiKeys: Insert<typeof schema.apiKeys>[];
  invites: Insert<typeof schema.invites>[];
  passwordResets: Insert<typeof schema.passwordResets>[];
  mcpConnections: Insert<typeof schema.mcpConnections>[];
  mcpConnectionWorkspaces: Insert<typeof schema.mcpConnectionWorkspaces>[];
}

/** Every active teammate signs in with this password on a seeded local database. */
export const DEMO_PASSWORD = "elegant-demo-2026";

const workspaceId = data.workspace.id;
const seededAt = new Date().toISOString();

function userIdOf(agentId: string): string {
  return `us_${agentId.replace(/^ag_/, "")}`;
}

function agentIdByName(name: string): string | null {
  const agent = data.agents.find((candidate) => candidate.name === name);
  return agent ? agent.id : null;
}

async function people(): Promise<Pick<DemoRows, "users" | "agents">> {
  const users: DemoRows["users"] = [];
  const agents: DemoRows["agents"] = [];
  const demoHash = await hashPassword(DEMO_PASSWORD);
  for (const agent of data.agents) {
    const isMe = agent.id === data.currentAgentId;
    users.push({
      id: userIdOf(agent.id),
      email: agent.email.toLowerCase(),
      name: agent.name,
      jobTitle: agent.jobTitle,
      avatarUrl: agent.avatarUrl,
      pendingEmail: null,
      // An invited teammate hasn't set a password yet.
      passwordHash: agent.status === "active" ? demoHash : null,
      createdAt: seededAt,
    });
    agents.push({
      id: agent.id,
      workspaceId,
      userId: userIdOf(agent.id),
      roleId: agent.roleId,
      status: agent.status,
      availability: agent.availability,
      signature: isMe ? data.profile.signature : "",
      preferences: data.preferences,
      setupChecklistDismissed: data.setupChecklistHiddenBy.includes(agent.id),
      createdAt: seededAt,
      trashedAt: agent.trashedAt,
    });
  }
  return { users, agents };
}

/** The demo has no record of when a ticket closed; a closed one closed with its last message, as migration 0010 assumes. */
function closedAtOf(ticket: Ticket): string | null {
  if (ticket.status === "closed") {
    return ticket.lastMessageAt;
  }
  return null;
}

function ticketRow(ticket: Ticket): Insert<typeof schema.tickets> {
  let assigneeAgentId: string | null = null;
  if (ticket.assignee.kind === "agent") {
    assigneeAgentId = ticket.assignee.agentId;
  }
  return {
    id: ticket.id,
    workspaceId,
    number: ticket.number,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    assigneeKind: ticket.assignee.kind,
    assigneeAgentId,
    mailboxId: ticket.mailboxId,
    channel: ticket.channel,
    customerId: ticket.customerId,
    preview: ticket.preview,
    lastMessageAt: ticket.lastMessageAt,
    messageCount: ticket.messages.length,
    unread: ticket.unread,
    chatStatus: ticket.chat ? ticket.chat.status : null,
    chatCustomerOnline: ticket.chat ? ticket.chat.customerOnline : false,
    chatWaitingSince: ticket.chat ? ticket.chat.waitingSince : null,
    chatCustomerTyping: false,
    snoozedUntil: ticket.snoozedUntil,
    mergedIntoTicketId: ticket.mergedInto ? ticket.mergedInto.id : null,
    createdAt: ticket.createdAt,
    closedAt: closedAtOf(ticket),
    trashedAt: ticket.trashedAt,
  };
}

function messageRow(message: Message): Insert<typeof schema.messages> {
  return {
    id: message.id,
    workspaceId,
    ticketId: message.ticketId,
    kind: message.kind,
    authorId: message.authorId,
    authorName: message.authorName,
    body: message.body,
    event: message.event,
    eventTicketId: message.eventTicket ? message.eventTicket.id : null,
    eventDetail: message.eventDetail,
    ratingScore: message.rating ? message.rating.score : null,
    ratingComment: message.rating ? message.rating.comment : null,
    signature: message.signature,
    createdAt: message.createdAt,
  };
}

function conversations(): Pick<DemoRows, "tickets" | "ticketTags" | "messages" | "attachments"> {
  const rows: Pick<DemoRows, "tickets" | "ticketTags" | "messages" | "attachments"> = { tickets: [], ticketTags: [], messages: [], attachments: [] };
  for (const ticket of data.tickets) {
    rows.tickets.push(ticketRow(ticket));
    for (const tagId of ticket.tagIds) {
      rows.ticketTags.push({ workspaceId, ticketId: ticket.id, tagId });
    }
    for (const message of ticket.messages) {
      rows.messages.push(messageRow(message));
      for (const file of message.attachments) {
        rows.attachments.push({
          id: file.id,
          workspaceId,
          messageId: message.id,
          fileName: file.fileName,
          sizeBytes: file.sizeBytes,
          contentType: file.contentType,
          width: file.width,
          height: file.height,
          // seed-demo.ts puts the file from public/demo-files here.
          storageKey: attachmentStorageKey(workspaceId, file.id),
          createdAt: message.createdAt,
        });
      }
    }
  }
  return rows;
}

function knowledgeBase(): Pick<DemoRows, "kbCategories" | "kbArticles"> {
  const kbCategories: DemoRows["kbCategories"] = [];
  data.kbCategories.forEach((category, position) => {
    kbCategories.push({
      id: category.id,
      workspaceId,
      name: category.name,
      slug: category.slug,
      description: category.description,
      icon: category.icon,
      position,
    });
  });
  const kbArticles: DemoRows["kbArticles"] = [];
  for (const article of data.kbArticles) {
    kbArticles.push({
      id: article.id,
      workspaceId,
      categoryId: article.categoryId,
      title: article.title,
      slug: article.slug,
      body: article.body,
      status: article.status,
      position: article.position,
      authorAgentId: agentIdByName(article.authorName),
      views: article.views,
      helpfulCount: article.helpfulVotes.helpful,
      notHelpfulCount: article.helpfulVotes.notHelpful,
      updatedAt: article.updatedAt,
      trashedAt: article.trashedAt,
    });
  }
  return { kbCategories, kbArticles };
}

function settings(): DemoRows["workspaceSettings"] {
  const documents: Record<string, unknown> = {
    helpCentre: data.helpCentreSettings,
    widget: data.widgetSettings,
    // The demo shows a saved key's last four characters but holds no real key.
    ai: { ...data.aiSettings, encryptedApiKey: null },
    satisfaction: satisfactionSettings,
    businessHours,
    autoClose,
  };
  const rows: DemoRows["workspaceSettings"] = [];
  for (const [kind, value] of Object.entries(documents)) {
    rows.push({ workspaceId, kind, value, updatedAt: seededAt });
  }
  return rows;
}

async function developerAccess(): Promise<Pick<DemoRows, "apiKeys" | "mcpConnections" | "mcpConnectionWorkspaces">> {
  const apiKeys: DemoRows["apiKeys"] = [];
  for (const key of data.apiKeys) {
    // The demo keys' secrets were never shown to anyone, so they are random and unusable.
    apiKeys.push({ ...key, workspaceId, agentId: data.currentAgentId, secretHash: await hashToken(randomToken()) });
  }
  const mcpConnections: DemoRows["mcpConnections"] = [];
  const mcpConnectionWorkspaces: DemoRows["mcpConnectionWorkspaces"] = [];
  for (const connection of data.mcpConnections) {
    const agentId = agentIdByName(connection.agentName) ?? data.currentAgentId;
    mcpConnections.push({
      id: connection.id,
      userId: userIdOf(agentId),
      grantOwnerId: userIdOf(agentId),
      // The demo connections have no sign-in behind them, so no app can use them.
      clientId: `demo-${connection.id}`,
      clientName: connection.clientName,
      connectedAt: connection.connectedAt,
    });
    mcpConnectionWorkspaces.push({ connectionId: connection.id, workspaceId, agentId, lastUsedAt: connection.lastUsedAt });
  }
  return { apiKeys, mcpConnections, mcpConnectionWorkspaces };
}

const HOUR_MS = 60 * 60_000;

function highestTicketNumber(tickets: DemoRows["tickets"]): number {
  let highest = 0;
  for (const ticket of tickets) {
    highest = Math.max(highest, ticket.number);
  }
  return highest;
}

function inFromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

async function accountLinks(): Promise<Pick<DemoRows, "invites" | "passwordResets">> {
  const invites: DemoRows["invites"] = [
    {
      id: "inv_jonas",
      tokenHash: await hashToken("inv_jonas"),
      workspaceId,
      agentId: "ag_jonas",
      inviterAgentId: data.currentAgentId,
      createdAt: seededAt,
      expiresAt: inFromNow(7 * 24 * HOUR_MS),
      acceptedAt: null,
    },
    {
      id: "inv_used",
      tokenHash: await hashToken("inv_used"),
      workspaceId,
      agentId: "ag_leo",
      inviterAgentId: data.currentAgentId,
      createdAt: seededAt,
      expiresAt: inFromNow(7 * 24 * HOUR_MS),
      acceptedAt: seededAt,
    },
  ];
  const passwordResets: DemoRows["passwordResets"] = [
    { id: "rst_demo", tokenHash: await hashToken("rst_demo"), userId: userIdOf(data.currentAgentId), createdAt: seededAt, expiresAt: inFromNow(HOUR_MS), usedAt: null },
    { id: "rst_expired", tokenHash: await hashToken("rst_expired"), userId: "us_daniel", createdAt: seededAt, expiresAt: inFromNow(-HOUR_MS), usedAt: null },
  ];
  return { invites, passwordResets };
}

export async function demoRows(): Promise<DemoRows> {
  const { users, agents } = await people();
  const { tickets, ticketTags, messages, attachments } = conversations();
  const { kbCategories, kbArticles } = knowledgeBase();
  const { apiKeys, mcpConnections, mcpConnectionWorkspaces } = await developerAccess();
  const { invites, passwordResets } = await accountLinks();

  const teamMembers: DemoRows["teamMembers"] = [];
  for (const team of data.teams) {
    for (const agentId of team.memberIds) {
      teamMembers.push({ workspaceId, teamId: team.id, agentId });
    }
  }

  return {
    // The workspace's ticket counter starts past the demo's numbers, so the next ticket follows on.
    workspaces: [{ ...data.workspace, lastTicketNumber: highestTicketNumber(tickets), createdAt: seededAt }],
    roles: BUILT_IN_ROLES.map((role) => ({ ...role, workspaceId, builtIn: true, trashedAt: null })),
    users,
    agents,
    teams: data.teams.map((team) => ({
      id: team.id,
      workspaceId,
      name: team.name,
      description: team.description,
      createdAt: seededAt,
      trashedAt: team.trashedAt,
    })),
    teamMembers,
    mailboxes: data.mailboxes.map((mailbox) => ({ ...mailbox, workspaceId, createdAt: seededAt })),
    tags: data.tags.map((tag) => ({ ...tag, workspaceId })),
    customers: data.customers.map((customer) => ({
      id: customer.id,
      workspaceId,
      name: customer.name,
      email: customer.email.toLowerCase(),
      company: customer.company,
      createdAt: customer.createdAt,
      lastSeenAt: customer.lastSeenAt,
      trashedAt: customer.trashedAt,
    })),
    tickets,
    ticketTags,
    messages,
    attachments,
    notifications: data.notifications.map((notification) => ({ ...notification, workspaceId, agentId: data.currentAgentId })),
    savedReplies: data.savedReplies.map((reply) => ({ ...reply, workspaceId, createdAt: seededAt })),
    kbCategories,
    kbArticles,
    workspaceSettings: settings(),
    automationRules: automationRules.map((rule, position) => ({ ...rule, workspaceId, position })),
    automationRoundRobin: Object.entries(lastRoundRobinAgents).map(([teamId, lastAgentId]) => ({ workspaceId, teamId, lastAgentId })),
    apiKeys,
    mcpConnections,
    mcpConnectionWorkspaces,
    invites,
    passwordResets,
  };
}
