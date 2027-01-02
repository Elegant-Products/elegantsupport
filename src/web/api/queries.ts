import { useEffect, useRef, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type {
  Agent,
  AgentPreferences,
  Attachment,
  CoreSetupStepId,
  DataExport,
  Id,
  KbArticle,
  KbCategory,
  KbCategoryInput,
  LiveEvent,
  LiveRecords,
  Message,
  Notification,
  PushTestMessage,
  ReplyDraft,
  ReplyDraftInput,
  ReplyFinish,
  Ticket,
  TicketLicenceRef,
  TicketFilter,
  TicketPatch,
  TrashKind,
  WebhookEvent,
  BulkTicketChange,
} from "../../shared/types";
import { api, type AcceptInviteInput } from "./index";
import { turnOffPush, turnOnPush } from "../notifications/push";
import { putBackLists, showChangeInLists, snapshotLists, withChange, withPatch } from "./ticket-cache";
import { isInNativeApp } from "../lib/native-app";
import { inIdOrder } from "../lib/reorder";
import type { ListPage } from "../../shared/pages";

/**
 * Every screen reads and writes data through these hooks. Each section of a
 * page calls its own hook, so it loads, fails and retries on its own.
 */

export const keys = {
  workspace: ["workspace"] as QueryKey,
  currentAgent: ["current-agent"] as QueryKey,
  preferences: ["preferences"] as QueryKey,
  agents: ["agents"] as QueryKey,
  teams: ["teams"] as QueryKey,
  roles: ["roles"] as QueryKey,
  mailboxes: ["mailboxes"] as QueryKey,
  tags: ["tags"] as QueryKey,
  inboxCounts: ["inbox-counts"] as QueryKey,
  // Under "inbox-counts", so it refreshes whenever those do.
  unreadByWorkspace: ["inbox-counts", "unread-by-workspace"] as QueryKey,
  tickets: ["tickets"] as QueryKey,
  ticketList: (filter: TicketFilter) => ["tickets", "list", filter] as QueryKey,
  ticket: (ticketId: Id) => ["tickets", "detail", ticketId] as QueryKey,
  // Not under "tickets": a ticket changes often, and its draft only when this agent writes.
  replyDraft: (ticketId: Id) => ["reply-drafts", "detail", ticketId] as QueryKey,
  draftTicketIds: ["reply-drafts", "ticket-ids"] as QueryKey,
  savedReplies: ["saved-replies"] as QueryKey,
  customers: ["customers"] as QueryKey,
  customerList: (search: string) => ["customers", "list", search] as QueryKey,
  customer: (customerId: Id) => ["customers", "detail", customerId] as QueryKey,
  // A customer's tickets sit under "tickets", so they refresh whenever a ticket changes.
  customerTickets: (customerId: Id) => ["tickets", "customer", customerId] as QueryKey,
  kb: ["kb"] as QueryKey,
  kbCategories: ["kb", "categories"] as QueryKey,
  // Settings → Help centre names its public categories, so deleting a category refreshes it too.
  helpCentre: ["help-centre"] as QueryKey,
  helpCentreSettings: ["help-centre", "settings"] as QueryKey,
  kbArticles: (categoryId: Id | null) => ["kb", "articles", categoryId] as QueryKey,
  kbArticle: (articleId: Id) => ["kb", "article", articleId] as QueryKey,
  attachmentFile: (attachmentId: Id) => ["attachments", "file", attachmentId] as QueryKey,
  originalEmail: (messageId: Id) => ["original-emails", messageId] as QueryKey,
  attachmentText: (attachmentId: Id) => ["attachments", "text", attachmentId] as QueryKey,
  aiSettings: ["ai-settings"] as QueryKey,
  fluentCartSettings: ["fluentcart-settings"] as QueryKey,
  // Purchases come from the connected stores, so connecting or disconnecting one refreshes them all.
  purchases: ["purchases"] as QueryKey,
  customerPurchases: (customerId: Id) => ["purchases", customerId] as QueryKey,
  licenceSites: (ref: TicketLicenceRef) => ["licence-sites", ref] as QueryKey,
  widgetSettings: ["widget-settings"] as QueryKey,
  widgetSites: ["widget-sites"] as QueryKey,
  apiKeys: ["api-keys"] as QueryKey,
  mcpServerUrl: ["mcp-server-url"] as QueryKey,
  mcpConnections: ["mcp-connections"] as QueryKey,
  siteConnection: (returnUrl: string) => ["site-connection", returnUrl] as QueryKey,
  mcpConsent: (request: string) => ["mcp-consent", request] as QueryKey,
  // Search results carry each ticket's status, so they sit under "tickets" and refresh whenever a ticket changes.
  search: (query: string) => ["tickets", "search", query] as QueryKey,
  notifications: ["notifications"] as QueryKey,
  pushDevices: ["push-devices"] as QueryKey,
  trashList: (kind: TrashKind) => ["trash", kind] as QueryKey,
  profile: ["profile"] as QueryKey,
  satisfactionSettings: ["satisfaction-settings"] as QueryKey,
  // Ratings come from tickets, so they sit under "tickets" and refresh whenever a ticket changes.
  customerRatings: (customerId: Id) => ["tickets", "customer-ratings", customerId] as QueryKey,
  passwordResetLink: (token: string) => ["password-reset-link", token] as QueryKey,
  invite: (token: string) => ["invite", token] as QueryKey,
  webhooks: ["webhooks"] as QueryKey,
  webhookEndpoints: ["webhooks", "endpoints"] as QueryKey,
  webhookDeliveries: (endpointId: Id) => ["webhooks", "deliveries", endpointId] as QueryKey,
  setupChecklist: ["setup-checklist"] as QueryKey,
  dataExports: ["data-exports"] as QueryKey,
};

// ---------- Reads ----------

export const useWorkspace = () => useQuery({ queryKey: keys.workspace, queryFn: api.getWorkspace });
export const useCurrentAgent = () => useQuery({ queryKey: keys.currentAgent, queryFn: api.getCurrentAgent });
export const usePreferences = () => useQuery({ queryKey: keys.preferences, queryFn: api.getPreferences });
export const useAgents = () => useQuery({ queryKey: keys.agents, queryFn: api.listAgents });
export const useTeams = () => useQuery({ queryKey: keys.teams, queryFn: api.listTeams });
export const useRoles = () => useQuery({ queryKey: keys.roles, queryFn: api.listRoles });
export const useMailboxes = () => useQuery({ queryKey: keys.mailboxes, queryFn: api.listMailboxes });
export const useTags = () => useQuery({ queryKey: keys.tags, queryFn: api.listTags });
export const useInboxCounts = () => useQuery({ queryKey: keys.inboxCounts, queryFn: api.getInboxCounts });

/** Live events cover only the open workspace, so the others' tickets are asked for this often. */
const UNREAD_REFRESH_MS = 60_000;

/**
 * Unread tickets in each of the person's workspaces, for the workspace switcher and the number
 * on the desktop or mobile app's icon. In those apps it keeps refreshing while the window is hidden.
 */
export function useUnreadByWorkspace({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: keys.unreadByWorkspace,
    queryFn: api.getUnreadByWorkspace,
    enabled,
    refetchInterval: UNREAD_REFRESH_MS,
    refetchIntervalInBackground: isInNativeApp,
  });
}

export const useSavedReplies = () => useQuery({ queryKey: keys.savedReplies, queryFn: api.listSavedReplies });
export const useKbCategories = () => useQuery({ queryKey: keys.kbCategories, queryFn: api.listKbCategories });
/** Read again on coming back to the tab: the allowed websites are saved as a whole list, so the form starts from the latest one. */
export const useWidgetSettings = () => useQuery({ queryKey: keys.widgetSettings, queryFn: api.getWidgetSettings, refetchOnWindowFocus: true });
/** How often a page waiting for the widget to appear looks again. */
const WIDGET_SITES_POLL_MS = 4000;

/** The websites the widget has loaded on. `waiting` keeps looking, for a page open while someone installs it. */
export function useWidgetSites({ waiting }: { waiting: boolean }) {
  return useQuery({
    queryKey: keys.widgetSites,
    queryFn: api.listWidgetSites,
    refetchOnWindowFocus: true,
    refetchInterval: waiting ? WIDGET_SITES_POLL_MS : false,
  });
}
export const useAiSettings = () => useQuery({ queryKey: keys.aiSettings, queryFn: api.getAiSettings });
export const useFluentCartSettings = () => useQuery({ queryKey: keys.fluentCartSettings, queryFn: api.getFluentCartSettings });
export const useApiKeys = () => useQuery({ queryKey: keys.apiKeys, queryFn: api.listApiKeys });
export const useMcpServerUrl = () => useQuery({ queryKey: keys.mcpServerUrl, queryFn: api.getMcpServerUrl });
export const useMcpConnections = () => useQuery({ queryKey: keys.mcpConnections, queryFn: api.listMcpConnections });
export const useNotifications = () => useQuery({ queryKey: keys.notifications, queryFn: api.listNotifications });
export const usePushDevices = () => useQuery({ queryKey: keys.pushDevices, queryFn: api.listPushDevices });
export const useTurnOnPush = () => useApiMutation(turnOnPush, [keys.pushDevices]);
export const useTurnOffPush = () => useApiMutation(turnOffPush, [keys.pushDevices]);

/** A test push to one device. The list refreshes either way: a device the push service no longer knows is removed. */
export function useTestPush() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { deviceId: Id; message: PushTestMessage }) => api.testPushDevice(input.deviceId, input.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.pushDevices }),
  });
}

/** A paged list as the screens read it: every page loaded so far, in order, and the whole list's size. */
export interface LoadedList<Item> {
  items: Item[];
  total: number;
}

/** Joins the loaded pages into one list. */
function joinPages<Item>(data: InfiniteData<ListPage<Item>>): LoadedList<Item> {
  const items: Item[] = [];
  for (const page of data.pages) {
    items.push(...page.items);
  }
  const lastPage = data.pages[data.pages.length - 1];
  return { items, total: lastPage?.total ?? 0 };
}

/** Where the next page starts, or undefined once every item is loaded. */
function nextOffset<Item>(lastPage: ListPage<Item>, pages: Array<ListPage<Item>>): number | undefined {
  let loaded = 0;
  for (const page of pages) {
    loaded += page.items.length;
  }
  if (loaded >= lastPage.total || lastPage.items.length === 0) {
    return undefined;
  }
  return loaded;
}

/** A view's tickets a page at a time. `fetchNextPage` loads the next page; `hasNextPage` says whether there is one. */
export function useTickets(filter: TicketFilter) {
  return useInfiniteQuery({
    queryKey: keys.ticketList(filter),
    queryFn: ({ pageParam }) => api.listTickets(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    select: joinPages,
    placeholderData: keepPreviousData,
  });
}

export function useTicket(ticketId: Id | undefined) {
  return useQuery({
    queryKey: keys.ticket(ticketId ?? ""),
    queryFn: () => api.getTicket(ticketId ?? ""),
    enabled: Boolean(ticketId),
  });
}

/** The matching customers a page at a time, like useTickets. */
export function useCustomers(search: string) {
  return useInfiniteQuery({
    queryKey: keys.customerList(search),
    queryFn: ({ pageParam }) => api.listCustomers(search, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    select: joinPages,
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(customerId: Id | undefined) {
  return useQuery({ queryKey: keys.customer(customerId ?? ""), queryFn: () => api.getCustomer(customerId ?? ""), enabled: Boolean(customerId) });
}

export function useCustomerTickets(customerId: Id | undefined) {
  return useQuery({
    queryKey: keys.customerTickets(customerId ?? ""),
    queryFn: () => api.listCustomerTickets(customerId ?? ""),
    enabled: Boolean(customerId),
  });
}

export function useKbArticles(categoryId: Id | null) {
  return useQuery({ queryKey: keys.kbArticles(categoryId), queryFn: () => api.listKbArticles(categoryId) });
}

export function useKbArticle(articleId: Id | undefined) {
  return useQuery({ queryKey: keys.kbArticle(articleId ?? ""), queryFn: () => api.getKbArticle(articleId ?? ""), enabled: Boolean(articleId) });
}

/** Searches everything once the query has 2 characters. Each query has its own cache entry, so a slow older answer never replaces a newer one. */
export function useSearch(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: keys.search(trimmed),
    queryFn: () => api.search(trimmed),
    enabled: trimmed.length >= 2,
    placeholderData: (previous) => previous,
  });
}

// ---------- Writes ----------

/**
 * A mutation that refreshes the listed queries when it succeeds.
 * Screens show success and errors themselves, next to the control that was used.
 */
export function useApiMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, refresh: QueryKey[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all(refresh.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

export const useUpdateWorkspace = () => useApiMutation(api.updateWorkspace, [keys.workspace]);
export const useSignIn = () => useMutation({ mutationFn: api.signIn });

/** Signs out and forgets everything cached for this agent, so the next sign-in starts clean. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: api.signOut, onSuccess: () => queryClient.clear() });
}
const useSavePreferences = () => useApiMutation(api.savePreferences, [keys.preferences]);

/**
 * Changes some of the signed-in agent's preferences (appearance, shortcuts).
 * The change shows straight away: the cached preferences update first, so
 * quick changes build on each other. Then it saves. If saving fails, the
 * cache goes back to what was saved and `saveFailed` is true so the screen can say so.
 */
export function useChangePreferences() {
  const queryClient = useQueryClient();
  const savePreferences = useSavePreferences();
  const [saveFailed, setSaveFailed] = useState(false);

  function change(patch: Partial<AgentPreferences>) {
    const previous = queryClient.getQueryData<AgentPreferences>(keys.preferences);
    if (!previous) {
      return;
    }
    const next: AgentPreferences = { ...previous, ...patch };
    setSaveFailed(false);
    queryClient.setQueryData(keys.preferences, next);
    savePreferences.mutate(next, {
      onError: () => {
        setSaveFailed(true);
        queryClient.setQueryData(keys.preferences, previous);
      },
    });
  }

  return { change, saveFailed };
}

/**
 * Sets the signed-in agent's availability. The top bar shows the new status
 * straight away; if saving fails, it goes back to what was saved.
 */
export function useSetAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.setAvailability,
    onMutate: (availability) => {
      const previous = queryClient.getQueryData<Agent>(keys.currentAgent);
      if (previous) {
        queryClient.setQueryData<Agent>(keys.currentAgent, { ...previous, availability });
      }
      return { previous };
    },
    onError: (_error, _availability, context) => {
      if (context?.previous) {
        queryClient.setQueryData(keys.currentAgent, context.previous);
      }
    },
    onSuccess: async (agent) => {
      queryClient.setQueryData(keys.currentAgent, agent);
      await queryClient.invalidateQueries({ queryKey: keys.agents });
    },
  });
}

// ---------- Profile ----------

export const useProfile = () => useQuery({ queryKey: keys.profile, queryFn: api.getProfile });
// The name and photo also show in the top bar and on the team pages, so those refresh too.
export const useUpdateProfile = () => useApiMutation(api.updateProfile, [keys.profile, keys.currentAgent, keys.agents]);
export const useRequestEmailChange = () => useApiMutation(api.requestEmailChange, [keys.profile]);
export const useResendEmailChange = () => useApiMutation(api.resendEmailChange, [keys.profile]);
export const useCancelEmailChange = () => useApiMutation(api.cancelEmailChange, [keys.profile]);
export const useChangePassword = () => useMutation({ mutationFn: api.changePassword });

export const useInviteAgent = () => useApiMutation(api.inviteAgent, [keys.agents]);
export const useUpdateAgentRole = () => useApiMutation((input: { agentId: Id; roleId: Id }) => api.updateAgentRole(input.agentId, input.roleId), [keys.agents]);

/**
 * A mutation whose result shows straight away: `preview` changes the loaded
 * query to how it will look, and the save follows. If saving fails, the query
 * goes back to what was saved and the mutation's error says why. That query
 * refreshes afterwards; `refreshKey` widens it to others that show the same data.
 */
export function useOptimisticMutation<TInput, TData>(
  mutationFn: (input: TInput) => Promise<unknown>,
  queryKey: QueryKey,
  preview: (current: TData, input: TInput) => TData,
  refreshKey: QueryKey = queryKey,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: async (input: TInput) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<TData>(queryKey);
      if (before !== undefined) {
        queryClient.setQueryData<TData>(queryKey, preview(before, input));
      }
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before !== undefined) {
        queryClient.setQueryData<TData>(queryKey, context.before);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: refreshKey }),
  });
}

// Saving a team changes its members' teamIds too, so both lists refresh.
export const useSaveTeam = () => useApiMutation(api.saveTeam, [keys.teams, keys.agents]);

export const useCreateMailbox = () => useApiMutation(api.createMailbox, [keys.mailboxes]);
export const useCreateTag = () => useApiMutation(api.createTag, [keys.tags]);

const TICKET_UPDATE_KEY = ["update-ticket"];

function currentAgentIdFrom(queryClient: QueryClient): Id {
  return queryClient.getQueryData<Agent>(keys.currentAgent)?.id ?? "";
}

/**
 * Changes one ticket's properties. The ticket and the lists show the change
 * straight away (ticket-cache.ts); if saving fails they go back. They refresh
 * once the last change in flight is done, so an earlier one's answer never
 * hides a later one.
 */
export function useUpdateTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TICKET_UPDATE_KEY,
    mutationFn: (input: { ticketId: Id; patch: TicketPatch }) => api.updateTicket(input.ticketId, input.patch),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: keys.tickets });
      const ticketKey = keys.ticket(input.ticketId);
      const ticket = queryClient.getQueryData<Ticket>(ticketKey);
      const lists = snapshotLists(queryClient);
      if (ticket) {
        queryClient.setQueryData(ticketKey, withPatch(ticket, input.patch));
      }
      showChangeInLists(queryClient, new Set([input.ticketId]), (listed) => withPatch(listed, input.patch), currentAgentIdFrom(queryClient));
      return { ticket, lists };
    },
    onError: (_error, input, context) => {
      if (!context) {
        return;
      }
      if (context.ticket) {
        queryClient.setQueryData(keys.ticket(input.ticketId), context.ticket);
      }
      putBackLists(queryClient, context.lists);
    },
    // Not awaited, so the screen can say what happened as soon as the server answers.
    onSettled: () => {
      const isLastInFlight = queryClient.isMutating({ mutationKey: TICKET_UPDATE_KEY }) === 1;
      if (isLastInFlight) {
        void queryClient.invalidateQueries({ queryKey: keys.tickets });
        void queryClient.invalidateQueries({ queryKey: keys.inboxCounts });
      }
    },
  });
}

interface NewMessageInput {
  ticketId: Id;
  kind: "reply" | "note";
  body: string;
  /** Files already uploaded with useUploadAttachment. */
  attachments: Attachment[];
  finish: ReplyFinish | undefined;
  /** For "closeTicket": false closes without asking the customer for a rating. */
  askForRating: boolean | undefined;
}

function idsOf(attachments: Attachment[]): Id[] {
  const ids: Id[] = [];
  for (const attachment of attachments) {
    ids.push(attachment.id);
  }
  return ids;
}

/** The ticket as it will look once the message is saved: Send and close closes it, and any other reply on a closed ticket moves it to Pending, as the server does. */
function withPendingMessage(ticket: Ticket, input: NewMessageInput, author: Agent | undefined): Ticket {
  const shown: Ticket = { ...ticket, messages: [...ticket.messages, pendingMessage(input, author)] };
  if (input.finish === "closeTicket") {
    return withPatch(shown, { status: "closed" });
  }
  if (input.kind === "reply" && ticket.status === "closed") {
    shown.status = "pending";
  }
  return shown;
}

/** The message as it will look once saved, so it can show in the thread before the server answers. */
function pendingMessage(input: NewMessageInput, author: Agent | undefined): Message {
  return {
    id: `pending-${Date.now()}`,
    ticketId: input.ticketId,
    kind: input.kind,
    authorId: author?.id ?? "",
    authorName: author?.name ?? "",
    body: input.body,
    event: null,
    eventTicket: null,
    eventDetail: null,
    createdAt: new Date().toISOString(),
    attachments: input.attachments,
    rating: null,
    // The server adds the signature; the thread shows it once the ticket refreshes.
    signature: null,
    delivery: null,
    sentBy: null,
    hasOriginalEmail: false,
  };
}

/**
 * Sends a reply or note. The message appears in the thread straight away
 * (which is what makes chat feel instant), and a reply on a closed ticket
 * shows it as Pending straight away too; if sending fails, it's taken back
 * out and the screen shows the error. The ticket and lists refresh afterwards.
 */
export function useAddMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewMessageInput) =>
      api.addMessage(input.ticketId, {
        kind: input.kind,
        body: input.body,
        attachmentIds: idsOf(input.attachments),
        finish: input.finish,
        askForRating: input.askForRating,
      }),
    onMutate: async (input) => {
      const ticketKey = keys.ticket(input.ticketId);
      await queryClient.cancelQueries({ queryKey: keys.tickets });
      const previous = queryClient.getQueryData<Ticket>(ticketKey);
      const lists = snapshotLists(queryClient);
      if (previous) {
        const author = queryClient.getQueryData<Agent>(keys.currentAgent);
        queryClient.setQueryData(ticketKey, withPendingMessage(previous, input, author));
      }
      if (input.finish === "closeTicket") {
        showChangeInLists(queryClient, new Set([input.ticketId]), (listed) => withPatch(listed, { status: "closed" }), currentAgentIdFrom(queryClient));
      }
      return { previous, lists };
    },
    onError: (_error, input, context) => {
      if (!context) {
        return;
      }
      if (context.previous) {
        queryClient.setQueryData(keys.ticket(input.ticketId), context.previous);
      }
      putBackLists(queryClient, context.lists);
    },
    onSettled: async () => {
      // A reply can close the ticket or move a closed one to Pending, which changes the inbox counts too.
      await queryClient.invalidateQueries({ queryKey: keys.tickets });
      await queryClient.invalidateQueries({ queryKey: keys.inboxCounts });
    },
  });
}

/** The tickets the signed-in agent has a draft on. */
export const useDraftTicketIds = () => useQuery({ queryKey: keys.draftTicketIds, queryFn: api.listDraftTicketIds });

/** The signed-in agent's unsent reply or note on a ticket, or null. */
export function useReplyDraft(ticketId: Id | undefined) {
  return useQuery({ queryKey: keys.replyDraft(ticketId ?? ""), queryFn: () => api.getReplyDraft(ticketId ?? ""), enabled: Boolean(ticketId) });
}

/** The tickets with a draft once this one gains or loses its own. Undefined until the list has loaded. */
function withDraftOn(ticketIds: Id[] | undefined, ticketId: Id, hasDraft: boolean): Id[] | undefined {
  if (ticketIds === undefined) {
    return undefined;
  }
  const others = ticketIds.filter((id) => id !== ticketId);
  if (hasDraft) {
    return [...others, ticketId];
  }
  return others;
}

/**
 * Saves the draft. The cache, and the Draft label in the list, have it straight away, so leaving the ticket and coming back
 * shows it before the server answers. One ticket's saves run in order, so an older one
 * never lands on top of a newer one.
 */
export function useSaveReplyDraft(ticketId: Id) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `reply-draft-${ticketId}` },
    mutationFn: (draft: ReplyDraftInput) => api.saveReplyDraft(ticketId, draft),
    onMutate: async (draft) => {
      const draftKey = keys.replyDraft(ticketId);
      await queryClient.cancelQueries({ queryKey: draftKey });
      const saved: ReplyDraft | null = draft.body.trim() === "" ? null : { ...draft, updatedAt: new Date().toISOString() };
      queryClient.setQueryData(draftKey, saved);
      await queryClient.cancelQueries({ queryKey: keys.draftTicketIds });
      queryClient.setQueryData<Id[]>(keys.draftTicketIds, (ticketIds) => withDraftOn(ticketIds, ticketId, saved !== null));
    },
    onError: () => queryClient.invalidateQueries({ queryKey: keys.draftTicketIds }),
  });
}

export const useDraftAiReply = () => useMutation({ mutationFn: api.draftAiReply });

/** A merge changes both tickets and the customer's list of conversations. */
export const useMergeTicket = () =>
  useApiMutation((input: { sourceId: Id; targetId: Id }) => api.mergeTicket(input.sourceId, input.targetId), [keys.tickets, keys.inboxCounts, keys.customers]);

/** Starting a conversation can add a customer as well as a ticket, so both refresh. */
export const useStartConversation = () => useApiMutation(api.startConversation, [keys.tickets, keys.inboxCounts, keys.customers]);

/**
 * Looks a ticket up when something needs it right away, like its status
 * before opening it from a notification. Shares the ticket's cache entry.
 */
export function useLookUpTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: Id) => queryClient.fetchQuery({ queryKey: keys.ticket(ticketId), queryFn: () => api.getTicket(ticketId) }),
  });
}

// ---------- Bulk actions in the ticket list ----------

interface BulkUpdateInput {
  ticketIds: Id[];
  change: BulkTicketChange;
}

function succeededIds(ticketIds: Id[], failedIds: Set<Id>): Set<Id> {
  const succeeded = new Set<Id>();
  for (const ticketId of ticketIds) {
    if (!failedIds.has(ticketId)) {
      succeeded.add(ticketId);
    }
  }
  return succeeded;
}

/**
 * One change to many tickets. The lists show it straight away (ticket-cache.ts);
 * if the call fails they go back, and if some tickets fail only those go back.
 * Moving to Trash and back reaches the Trash lists too, so every query refreshes then.
 */
export function useBulkUpdateTickets() {
  const queryClient = useQueryClient();

  function showInLists(ticketIds: Set<Id>, change: BulkTicketChange) {
    showChangeInLists(queryClient, ticketIds, (ticket) => withChange(ticket, change), currentAgentIdFrom(queryClient));
  }

  return useMutation({
    mutationFn: (input: BulkUpdateInput) => api.bulkUpdateTickets(input.ticketIds, input.change),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: keys.tickets });
      const snapshot = snapshotLists(queryClient);
      showInLists(new Set(input.ticketIds), input.change);
      return { snapshot };
    },
    onSuccess: (result, input, context) => {
      if (result.failed.length === 0) {
        return;
      }
      const failedIds = new Set(result.failed.map((failure) => failure.ticketId));
      putBackLists(queryClient, context.snapshot);
      showInLists(succeededIds(input.ticketIds, failedIds), input.change);
    },
    onError: (_error, _input, context) => {
      if (context) {
        putBackLists(queryClient, context.snapshot);
      }
    },
    // Not awaited, so the screen can say what happened as soon as the server answers.
    onSettled: (_result, _error, input) => {
      if (input.change.kind === "trash" || input.change.kind === "restore") {
        void queryClient.invalidateQueries();
        return;
      }
      void queryClient.invalidateQueries({ queryKey: keys.tickets });
      void queryClient.invalidateQueries({ queryKey: keys.inboxCounts });
    },
  });
}

export const useAcceptChat = () => useApiMutation(api.acceptChat, [keys.tickets, keys.inboxCounts]);
export const useEndChat = () => useApiMutation(api.endChat, [keys.tickets, keys.inboxCounts]);

// ---------- Live updates ----------

/** The queries a "records_changed" live event refreshes. Trash covers every kind's tab. */
function keyForRecords(records: LiveRecords): QueryKey {
  if (records === "tags") {
    return keys.tags;
  }
  if (records === "savedReplies") {
    return keys.savedReplies;
  }
  return ["trash"];
}

/** Shows or hides "Marco is typing" in the open chat. Only the conversation shows it, so the lists and counts stay as they are. */
function showCustomerTyping(queryClient: QueryClient, ticketId: Id, typing: boolean): void {
  queryClient.setQueryData<Ticket>(keys.ticket(ticketId), (ticket) => {
    if (!ticket?.chat) {
      return ticket;
    }
    return { ...ticket, chat: { ...ticket.chat, customerTyping: typing } };
  });
}

/**
 * Keeps tickets, inbox counts, notifications, tags, saved replies and Trash
 * current as live events arrive (a chat message, a customer typing, a new
 * chat, a new notification, a list another teammate changed), and passes
 * each event on. Mount it once, in the app frame.
 */
export function useLiveEvents(onEvent: (event: LiveEvent) => void) {
  const queryClient = useQueryClient();
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    return api.subscribeToLiveEvents((event) => {
      if (event.type === "resync") {
        // Events were missed while the connection was down: everything on screen may be out of date.
        void queryClient.invalidateQueries();
      } else if (event.type === "notification_created") {
        // A notification the agent turned off in the app never joins the bell's list.
        if (event.delivery.inApp) {
          void queryClient.invalidateQueries({ queryKey: keys.notifications });
        }
      } else if (event.type === "notification_elsewhere") {
        void queryClient.invalidateQueries({ queryKey: keys.unreadByWorkspace });
      } else if (event.type === "records_changed") {
        void queryClient.invalidateQueries({ queryKey: keyForRecords(event.records) });
      } else if (event.type === "customer_typing") {
        showCustomerTyping(queryClient, event.ticketId, event.typing);
      } else if (event.type === "reply_draft_changed") {
        void queryClient.invalidateQueries({ queryKey: keys.replyDraft(event.ticketId) });
        void queryClient.invalidateQueries({ queryKey: keys.draftTicketIds });
      } else {
        void queryClient.invalidateQueries({ queryKey: keys.tickets });
        void queryClient.invalidateQueries({ queryKey: keys.inboxCounts });
      }
      onEventRef.current(event);
    });
  }, [queryClient]);
}

// ---------- Notifications ----------

/** For a ticket in another of the person's workspaces. The page loads again there, since everything on screen belongs to this one. */
export const useEnterTicketWorkspace = () => useMutation({ mutationFn: api.enterTicketWorkspace, onSuccess: () => window.location.reload() });

/** Shows the matching notifications as read straight away. Returns the list as it was, to put back if saving fails. */
function showAsRead(queryClient: QueryClient, shouldMark: (notification: Notification) => boolean): Notification[] | undefined {
  const previous = queryClient.getQueryData<Notification[]>(keys.notifications);
  if (!previous) {
    return undefined;
  }
  const shown: Notification[] = [];
  for (const notification of previous) {
    if (shouldMark(notification)) {
      shown.push({ ...notification, read: true });
    } else {
      shown.push(notification);
    }
  }
  queryClient.setQueryData(keys.notifications, shown);
  return previous;
}

function putBack(queryClient: QueryClient, previous: Notification[] | undefined): void {
  if (previous) {
    queryClient.setQueryData(keys.notifications, previous);
  }
}

/** Marks a ticket and its notifications read. The bell updates straight away; if saving fails, it goes back. */
export function useMarkTicketRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.markTicketRead,
    onMutate: async (ticketId: Id) => {
      await queryClient.cancelQueries({ queryKey: keys.notifications });
      const previous = showAsRead(queryClient, (notification) => notification.ticketId === ticketId);
      return { previous };
    },
    onError: (_error, _ticketId, context) => putBack(queryClient, context?.previous),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.notifications });
      // Its workspace's unread number may have dropped, and its row loses the unread dot.
      void queryClient.invalidateQueries({ queryKey: keys.unreadByWorkspace });
      void queryClient.invalidateQueries({ queryKey: ["tickets", "list"] });
    },
  });
}

/** Marks every notification read, the same way. */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.markAllNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: keys.notifications });
      const previous = showAsRead(queryClient, () => true);
      return { previous };
    },
    onError: (_error, _input, context) => putBack(queryClient, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.notifications }),
  });
}

export const useSaveSavedReply = () => useApiMutation(api.saveSavedReply, [keys.savedReplies]);

export const useSaveKbArticle = () => useApiMutation(api.saveKbArticle, [keys.kb]);
export const useCreateKbCategory = () => useApiMutation(api.createKbCategory, [keys.kbCategories]);
export const useUpdateKbCategory = () =>
  useApiMutation((change: { categoryId: Id; input: KbCategoryInput }) => api.updateKbCategory(change.categoryId, change.input), [keys.kbCategories]);
/** Saves a new order for the categories, shown straight away. */
export const useReorderKbCategories = () => useOptimisticMutation(api.reorderKbCategories, keys.kbCategories, inIdOrder<KbCategory>);
/** Saves a new order for a category's articles, shown straight away. */
export const useReorderKbArticles = (categoryId: Id) =>
  useOptimisticMutation((articleIds: Id[]) => api.reorderKbArticles(categoryId, articleIds), keys.kbArticles(categoryId), inIdOrder<KbArticle>, keys.kb);
export const useDeleteKbCategory = () => useApiMutation(api.deleteKbCategory, [keys.kbCategories, keys.helpCentreSettings]);
export const useUploadImage = () => useMutation({ mutationFn: api.uploadImage });

interface UploadAttachmentInput {
  file: File;
  onProgress: (fraction: number) => void;
}

/** Uploads one file for a message. Several can run at once with mutateAsync; each reports its own progress. */
export const useUploadAttachment = () => useMutation({ mutationFn: (input: UploadAttachmentInput) => api.uploadAttachment(input.file, input.onProgress) });

/** An attachment's contents, loaded when the viewer shows it. */
export function useAttachmentFile(attachment: Attachment) {
  return useQuery({ queryKey: keys.attachmentFile(attachment.id), queryFn: () => api.readAttachment(attachment) });
}

async function readAttachmentText(attachment: Attachment): Promise<string> {
  const file = await api.readAttachment(attachment);
  return file.text();
}

/** A text attachment's contents, loaded when the viewer shows it. */
export function useAttachmentText(attachment: Attachment) {
  return useQuery({ queryKey: keys.attachmentText(attachment.id), queryFn: () => readAttachmentText(attachment) });
}

/** A customer's email as it was sent, loaded when it's opened. */
export function useOriginalEmail(messageId: Id) {
  return useQuery({ queryKey: keys.originalEmail(messageId), queryFn: () => api.readOriginalEmail(messageId) });
}

export const useSaveWidgetSettings = () => useApiMutation(api.saveWidgetSettings, [keys.widgetSettings, keys.widgetSites]);
export const useAllowWidgetSite = () => useApiMutation(api.allowWidgetSite, [keys.widgetSettings, keys.widgetSites]);

// ---------- Satisfaction ratings ----------

export const useSatisfactionSettings = () => useQuery({ queryKey: keys.satisfactionSettings, queryFn: api.getSatisfactionSettings });
export const useSaveSatisfactionSettings = () => useApiMutation(api.saveSatisfactionSettings, [keys.satisfactionSettings]);

export function useCustomerRatings(customerId: Id) {
  return useQuery({ queryKey: keys.customerRatings(customerId), queryFn: () => api.listCustomerRatings(customerId) });
}
export const useSaveAiSettings = () => useApiMutation(api.saveAiSettings, [keys.aiSettings]);

export const useSaveFluentCartSettings = () => useApiMutation(api.saveFluentCartSettings, [keys.fluentCartSettings, keys.purchases]);
export const useSaveLicenceActions = () => useApiMutation(api.saveLicenceActions, [keys.fluentCartSettings, keys.purchases]);
export const useStartFluentCartApproval = () => useMutation({ mutationFn: api.startFluentCartApproval });
export const useTestFluentCartConnection = () => useMutation({ mutationFn: api.testFluentCartConnection });
export const useDisconnectFluentCart = () => useApiMutation(api.disconnectFluentCart, [keys.fluentCartSettings, keys.purchases]);

// ---------- A customer's purchases ----------

export function useCustomerPurchases(customerId: Id) {
  return useQuery({ queryKey: keys.customerPurchases(customerId), queryFn: () => api.getCustomerPurchases(customerId, false) });
}

/** Asks the stores again instead of using their answer from the last 10 minutes, and shows the new answer. */
export function useRefreshCustomerPurchases(customerId: Id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.getCustomerPurchases(customerId, true),
    onSuccess: (purchases) => queryClient.setQueryData(keys.customerPurchases(customerId), purchases),
  });
}

/** Asked for when the agent opens the list, so a ticket opens without waiting for it. */
export function useLicenceSites(ref: TicketLicenceRef) {
  return useQuery({ queryKey: keys.licenceSites(ref), queryFn: () => api.getLicenceSites(ref) });
}

/** The key isn't kept in the query cache; the ticket refreshes to show the copy in its history. */
export function useCopyLicenceKey(ref: TicketLicenceRef) {
  return useApiMutation(() => api.copyLicenceKey(ref), [keys.ticket(ref.ticketId)]);
}

/**
 * Changes a licence in the store, then reads the purchases, its sites and the ticket's
 * history again. After an error too: a store that didn't answer may have done it.
 */
function useLicenceChange<TInput>(ref: TicketLicenceRef, customerId: Id, change: (input: TInput) => Promise<void>) {
  const queryClient = useQueryClient();
  const refreshPurchases = useRefreshCustomerPurchases(customerId);
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      refreshPurchases.mutate();
      await queryClient.invalidateQueries({ queryKey: keys.licenceSites(ref) });
      await queryClient.invalidateQueries({ queryKey: keys.ticket(ref.ticketId) });
    },
  });
}

export function useRemoveLicenceSite(ref: TicketLicenceRef, customerId: Id) {
  return useLicenceChange(ref, customerId, (siteId: string) => api.removeLicenceSite(ref, siteId));
}

export function useExtendLicence(ref: TicketLicenceRef, customerId: Id) {
  return useLicenceChange(ref, customerId, (expiresAt: string) => api.extendLicence(ref, expiresAt));
}

export function useReplaceLicenceKey(ref: TicketLicenceRef, customerId: Id) {
  return useLicenceChange(ref, customerId, () => api.replaceLicenceKey(ref));
}

export const useCreateApiKey = () => useApiMutation(api.createApiKey, [keys.apiKeys]);
export const useRevokeApiKey = () => useApiMutation(api.revokeApiKey, [keys.apiKeys]);
export const useRevokeMcpConnection = () => useApiMutation(api.revokeMcpConnection, [keys.mcpConnections]);

// ---------- The connect page (MCP sign-in) ----------

/** Each read starts a new consent on the server, with a new one-use handle, so the page reads once and keeps it. */
export function useMcpConsent(request: string) {
  return useQuery({ queryKey: keys.mcpConsent(request), queryFn: () => api.getMcpConsent(request), staleTime: Infinity });
}
export const useAllowMcpConsent = () => useApiMutation(api.allowMcpConsent, [keys.mcpConnections]);
/** The page asks once: switching back to the tab mustn't change what is being allowed. */
export function useSiteConnection(returnUrl: string) {
  return useQuery({ queryKey: keys.siteConnection(returnUrl), queryFn: () => api.getSiteConnection(returnUrl), staleTime: Infinity });
}

export const useAllowSiteConnection = () => useApiMutation(api.allowSiteConnection, [keys.widgetSettings]);
export const useOpenSiteWorkspace = () => useMutation({ mutationFn: api.openSiteWorkspace });
export const useDenyMcpConsent = () => useMutation({ mutationFn: api.denyMcpConsent });

// ---------- Trash ----------

export function useTrash<Kind extends TrashKind>(kind: Kind) {
  return useQuery({ queryKey: keys.trashList(kind), queryFn: () => api.listTrash(kind) });
}

/** Every kind's Trash at once, in the order given. The Trash page counts each tab from these. */
export function useTrashLists(kinds: TrashKind[]) {
  return useQueries({
    queries: kinds.map((kind) => ({ queryKey: keys.trashList(kind), queryFn: () => api.listTrash(kind) })),
  });
}

/** One record in Trash, or on its way there. */
export interface TrashItemRef {
  kind: TrashKind;
  id: Id;
}

/** A Trash action that finishes once every loaded query has refreshed, so a row stays pending until the lists are current. */
function useTrashMutation<TInput>(mutationFn: (input: TInput) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export const useRestoreFromTrash = () => useTrashMutation((item: TrashItemRef) => api.restoreFromTrash(item.kind, item.id));
export const useDeleteForever = () => useTrashMutation((item: TrashItemRef) => api.deleteForever(item.kind, item.id));
export const useRestoreAllFromTrash = () => useTrashMutation((kind: TrashKind) => api.restoreAllFromTrash(kind));

// ---------- Account: password reset and invites ----------

export const useRequestPasswordReset = () => useMutation({ mutationFn: api.requestPasswordReset });
export const usePasswordResetLink = (token: string) => useQuery({ queryKey: keys.passwordResetLink(token), queryFn: () => api.getPasswordResetLink(token) });
export const useResetPassword = () => useMutation({ mutationFn: api.resetPassword });
export const useInvite = (token: string) => useQuery({ queryKey: keys.invite(token), queryFn: () => api.getInvite(token) });
export const useAcceptInvite = () =>
  useApiMutation((input: { token: string; details: AcceptInviteInput }) => api.acceptInvite(input.token, input.details), [keys.agents]);

// ---------- Email-change and support-address confirmation, and first-run setup (pages outside the app frame) ----------

const emailChangeLinkKey = (token: string) => ["email-change-link", token] as QueryKey;
const mailboxConfirmationLinkKey = (token: string) => ["mailbox-confirmation-link", token] as QueryKey;
const installStatusKey: QueryKey = ["install-status"];

export const useEmailChangeLink = (token: string) => useQuery({ queryKey: emailChangeLinkKey(token), queryFn: () => api.getEmailChangeLink(token) });
export const useConfirmEmailChange = () => useApiMutation(api.confirmEmailChange, [keys.profile, keys.currentAgent, keys.agents]);
export const useMailboxConfirmationLink = (token: string) =>
  useQuery({ queryKey: mailboxConfirmationLinkKey(token), queryFn: () => api.getMailboxConfirmationLink(token) });
export const useConfirmMailbox = () => useApiMutation(api.confirmMailbox, [keys.mailboxes]);
export const useInstallStatus = () => useQuery({ queryKey: installStatusKey, queryFn: api.getInstallStatus });
export const useSetUpInstall = () => useMutation({ mutationFn: api.setUpInstall });

// ---------- Webhooks ----------

export const useWebhookEndpoints = () => useQuery({ queryKey: keys.webhookEndpoints, queryFn: api.listWebhookEndpoints });
export const useWebhookDeliveries = (endpointId: Id) =>
  useQuery({ queryKey: keys.webhookDeliveries(endpointId), queryFn: () => api.listWebhookDeliveries(endpointId) });
export const useCreateWebhookEndpoint = () => useApiMutation(api.createWebhookEndpoint, [keys.webhookEndpoints]);
export const useUpdateWebhookEndpoint = () =>
  useApiMutation(
    (input: { endpointId: Id; url: string; events: WebhookEvent[] }) => api.updateWebhookEndpoint(input.endpointId, { url: input.url, events: input.events }),
    [keys.webhookEndpoints],
  );
export const useSetWebhookEndpointEnabled = () =>
  useApiMutation((input: { endpointId: Id; enabled: boolean }) => api.setWebhookEndpointEnabled(input.endpointId, input.enabled), [keys.webhookEndpoints]);
export const useRollWebhookSecret = () => useApiMutation(api.rollWebhookSecret, [keys.webhookEndpoints]);
/** Sending or resending adds a delivery and changes the endpoint's last delivery, so both refresh. */
export const useSendWebhookTestEvent = () => useApiMutation(api.sendWebhookTestEvent, [keys.webhooks]);
export const useResendWebhookDelivery = () => useApiMutation(api.resendWebhookDelivery, [keys.webhooks]);
// ---------- Setup checklist ----------

export const useSetupChecklist = () => useQuery({ queryKey: keys.setupChecklist, queryFn: api.getSetupChecklist });

/** Whether one of the open app's setup steps is done. Every step reads the same cached checklist, so all six share one request. */
export function useCoreSetupStepDone(stepId: CoreSetupStepId) {
  return useQuery({
    queryKey: keys.setupChecklist,
    queryFn: api.getSetupChecklist,
    select: (checklist) => checklist.completedSteps.includes(stepId),
  });
}

// ---------- Export data ----------

/** How often the list checks again while an export runs. */
const DATA_EXPORT_POLL_MS = 2000;

/** Whether any export in the list is still being written. */
export function hasRunningExport(dataExports: DataExport[] | undefined): boolean {
  if (!dataExports) {
    return false;
  }
  return dataExports.some((dataExport) => dataExport.status === "running");
}

/** Checks again every 2 seconds while an export is running, and stops when none is. */
export function useDataExports() {
  return useQuery({
    queryKey: keys.dataExports,
    queryFn: api.listDataExports,
    refetchInterval: (query) => {
      if (hasRunningExport(query.state.data)) {
        return DATA_EXPORT_POLL_MS;
      }
      return false;
    },
  });
}

export const useStartDataExport = () => useApiMutation(api.startDataExport, [keys.dataExports]);

export const useSetSetupChecklistDismissed = () => useApiMutation(api.setSetupChecklistDismissed, [keys.setupChecklist]);

/**
 * Almost any write can finish a setup step (adding a mailbox, inviting a
 * teammate, sending a reply), so the checklist refreshes after every write
 * that succeeds, wherever it came from. The app shell mounts this once.
 */
export function useRefreshSetupChecklistOnWrites() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const mutationCache = queryClient.getMutationCache();
    return mutationCache.subscribe((event) => {
      if (event.type === "updated" && event.action.type === "success") {
        void queryClient.invalidateQueries({ queryKey: keys.setupChecklist });
      }
    });
  }, [queryClient]);
}
