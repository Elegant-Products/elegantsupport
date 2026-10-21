import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type {
  Agent,
  AgentAvailability,
  AgentPreferences,
  AgentRole,
  Id,
  LiveEvent,
  Message,
  TagColor,
  Ticket,
  TicketFilter,
  WidgetSettings,
} from "../../shared/types";
import { api, type AiSettingsInput, type KbArticleInput, type TeamInput, type TicketPatch } from "./index";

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
  mailboxes: ["mailboxes"] as QueryKey,
  tags: ["tags"] as QueryKey,
  inboxCounts: ["inbox-counts"] as QueryKey,
  tickets: ["tickets"] as QueryKey,
  ticketList: (filter: TicketFilter) => ["tickets", "list", filter] as QueryKey,
  ticket: (ticketId: Id) => ["tickets", "detail", ticketId] as QueryKey,
  savedReplies: ["saved-replies"] as QueryKey,
  customers: ["customers"] as QueryKey,
  customerList: (search: string) => ["customers", "list", search] as QueryKey,
  customer: (customerId: Id) => ["customers", "detail", customerId] as QueryKey,
  customerTickets: (customerId: Id) => ["customers", "tickets", customerId] as QueryKey,
  kb: ["kb"] as QueryKey,
  kbCategories: ["kb", "categories"] as QueryKey,
  kbArticles: (categoryId: Id | null) => ["kb", "articles", categoryId] as QueryKey,
  kbArticle: (articleId: Id) => ["kb", "article", articleId] as QueryKey,
  aiSettings: ["ai-settings"] as QueryKey,
  widgetSettings: ["widget-settings"] as QueryKey,
  apiKeys: ["api-keys"] as QueryKey,
  mcpServerUrl: ["mcp-server-url"] as QueryKey,
  mcpConnections: ["mcp-connections"] as QueryKey,
  search: (query: string) => ["search", query] as QueryKey,
};

// ---------- Reads ----------

export const useWorkspace = () => useQuery({ queryKey: keys.workspace, queryFn: api.getWorkspace });
export const useCurrentAgent = () => useQuery({ queryKey: keys.currentAgent, queryFn: api.getCurrentAgent });
export const usePreferences = () => useQuery({ queryKey: keys.preferences, queryFn: api.getPreferences });
export const useAgents = () => useQuery({ queryKey: keys.agents, queryFn: api.listAgents });
export const useTeams = () => useQuery({ queryKey: keys.teams, queryFn: api.listTeams });
export const useMailboxes = () => useQuery({ queryKey: keys.mailboxes, queryFn: api.listMailboxes });
export const useTags = () => useQuery({ queryKey: keys.tags, queryFn: api.listTags });
export const useInboxCounts = () => useQuery({ queryKey: keys.inboxCounts, queryFn: api.getInboxCounts });
export const useSavedReplies = () => useQuery({ queryKey: keys.savedReplies, queryFn: api.listSavedReplies });
export const useKbCategories = () => useQuery({ queryKey: keys.kbCategories, queryFn: api.listKbCategories });
export const useWidgetSettings = () => useQuery({ queryKey: keys.widgetSettings, queryFn: api.getWidgetSettings });
export const useAiSettings = () => useQuery({ queryKey: keys.aiSettings, queryFn: api.getAiSettings });
export const useApiKeys = () => useQuery({ queryKey: keys.apiKeys, queryFn: api.listApiKeys });
export const useMcpServerUrl = () => useQuery({ queryKey: keys.mcpServerUrl, queryFn: api.getMcpServerUrl });
export const useMcpConnections = () => useQuery({ queryKey: keys.mcpConnections, queryFn: api.listMcpConnections });

export function useTickets(filter: TicketFilter) {
  return useQuery({ queryKey: keys.ticketList(filter), queryFn: () => api.listTickets(filter), placeholderData: (previous) => previous });
}

export function useTicket(ticketId: Id | undefined) {
  return useQuery({ queryKey: keys.ticket(ticketId ?? ""), queryFn: () => api.getTicket(ticketId ?? ""), enabled: Boolean(ticketId) });
}

export function useCustomers(search: string) {
  return useQuery({ queryKey: keys.customerList(search), queryFn: () => api.listCustomers(search), placeholderData: (previous) => previous });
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
export const useSavePreferences = () => useApiMutation((preferences: AgentPreferences) => api.savePreferences(preferences), [keys.preferences]);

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
    mutationFn: (availability: AgentAvailability) => api.setAvailability(availability),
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

export const useInviteAgent = () => useApiMutation((input: { email: string; role: AgentRole }) => api.inviteAgent(input), [keys.agents]);
export const useUpdateAgentRole = () =>
  useApiMutation((input: { agentId: Id; role: AgentRole }) => api.updateAgentRole(input.agentId, input.role), [keys.agents]);
export const useRemoveAgent = () => useApiMutation(api.removeAgent, [keys.agents, keys.teams]);

// Saving or deleting a team changes its members' teamIds too, so both lists refresh.
export const useSaveTeam = () => useApiMutation((input: TeamInput) => api.saveTeam(input), [keys.teams, keys.agents]);
export const useDeleteTeam = () => useApiMutation(api.deleteTeam, [keys.teams, keys.agents]);

export const useCreateMailbox = () => useApiMutation((input: { name: string; supportAddress: string }) => api.createMailbox(input), [keys.mailboxes]);
export const useCreateTag = () => useApiMutation((input: { name: string; color: TagColor }) => api.createTag(input), [keys.tags]);
export const useDeleteTag = () => useApiMutation(api.deleteTag, [keys.tags, keys.tickets]);

export const useUpdateTicket = () =>
  useApiMutation((input: { ticketId: Id; patch: TicketPatch }) => api.updateTicket(input.ticketId, input.patch), [keys.tickets, keys.inboxCounts]);
interface NewMessageInput {
  ticketId: Id;
  kind: "reply" | "note";
  body: string;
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
    createdAt: new Date().toISOString(),
    attachments: [],
  };
}

/**
 * Sends a reply or note. The message appears in the thread straight away
 * (which is what makes chat feel instant); if sending fails, it's taken back
 * out and the screen shows the error. The ticket and lists refresh afterwards.
 */
export function useAddMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewMessageInput) => api.addMessage(input.ticketId, { kind: input.kind, body: input.body }),
    onMutate: async (input) => {
      const ticketKey = keys.ticket(input.ticketId);
      await queryClient.cancelQueries({ queryKey: ticketKey });
      const previous = queryClient.getQueryData<Ticket>(ticketKey);
      if (previous) {
        const author = queryClient.getQueryData<Agent>(keys.currentAgent);
        const shown: Ticket = { ...previous, messages: [...previous.messages, pendingMessage(input, author)] };
        queryClient.setQueryData(ticketKey, shown);
      }
      return { previous };
    },
    onError: (_error, input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(keys.ticket(input.ticketId), context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.tickets }),
  });
}
export const useDraftAiReply = () => useMutation({ mutationFn: api.draftAiReply });

export const useAcceptChat = () => useApiMutation(api.acceptChat, [keys.tickets, keys.inboxCounts]);
export const useEndChat = () => useApiMutation(api.endChat, [keys.tickets, keys.inboxCounts]);

// ---------- Live updates ----------

/**
 * Keeps tickets and inbox counts current as live events arrive (a chat
 * message, a customer typing, a new chat), and passes each event on.
 * Mount it once, in the app frame.
 */
export function useLiveEvents(onEvent: (event: LiveEvent) => void) {
  const queryClient = useQueryClient();
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    return api.subscribeToLiveEvents((event) => {
      void queryClient.invalidateQueries({ queryKey: keys.tickets });
      void queryClient.invalidateQueries({ queryKey: keys.inboxCounts });
      onEventRef.current(event);
    });
  }, [queryClient]);
}

export const useSaveSavedReply = () => useApiMutation((input: { id?: Id; name: string; body: string }) => api.saveSavedReply(input), [keys.savedReplies]);
export const useDeleteSavedReply = () => useApiMutation(api.deleteSavedReply, [keys.savedReplies]);

export const useSaveKbArticle = () => useApiMutation((input: KbArticleInput) => api.saveKbArticle(input), [keys.kb]);
export const useUploadImage = () => useMutation({ mutationFn: (file: File) => api.uploadImage(file) });
export const useDeleteKbArticle = () => useApiMutation(api.deleteKbArticle, [keys.kb]);

export const useSaveWidgetSettings = () =>
  useApiMutation((settings: Omit<WidgetSettings, "embedKey">) => api.saveWidgetSettings(settings), [keys.widgetSettings]);
export const useSaveAiSettings = () => useApiMutation((input: AiSettingsInput) => api.saveAiSettings(input), [keys.aiSettings]);

export const useCreateApiKey = () => useApiMutation(api.createApiKey, [keys.apiKeys]);
export const useRevokeApiKey = () => useApiMutation(api.revokeApiKey, [keys.apiKeys]);
export const useRevokeMcpConnection = () => useApiMutation(api.revokeMcpConnection, [keys.mcpConnections]);
