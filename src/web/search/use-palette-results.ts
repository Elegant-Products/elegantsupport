import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { FileText, History, MessageSquare, MessageSquareText, Ticket } from "lucide-react";
import type { SearchResults } from "../../shared/types";
import { useSearch } from "../api/queries";
import type { CommandContext } from "../extensions";
import { useDebouncedValue } from "../lib/use-debounced-value";
import { ticketPath } from "../screens/inbox/links";
import { useSidebarCollapsed } from "../shell/use-sidebar";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import type { PaletteGroup, PaletteItem } from "./palette-items";
import { matchQuickActions, suggestedQuickActions } from "./quick-actions";
import { clearRecentSearches, readRecentSearches } from "./recent-searches";

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 250;

interface PaletteResults {
  groups: PaletteGroup[];
  /** True while waiting for the pause in typing or for the server. */
  searching: boolean;
  failed: boolean;
  retry: () => void;
  retrying: boolean;
  /** The query is long enough, the search finished, and nothing matched. */
  noResults: boolean;
  /** Under 2 characters and no recent searches: show what can be searched. */
  showHint: boolean;
}

/** The groups the palette shows for a query, in order, with empty groups left out. */
export function usePaletteResults(query: string): PaletteResults {
  const { t } = useTranslation("search");
  const { bindings } = useShortcutBindings();
  const { collapsed: sidebarCollapsed } = useSidebarCollapsed();
  const commandContext: CommandContext = { sidebarCollapsed };
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const trimmed = query.trim();
  const debounced = useDebouncedValue(trimmed, DEBOUNCE_MS);
  const search = useSearch(debounced);

  if (trimmed.length < MIN_QUERY_LENGTH) {
    const groups: PaletteGroup[] = [];
    if (recentSearches.length > 0) {
      const clear = () => {
        clearRecentSearches();
        setRecentSearches([]);
      };
      groups.push({ id: "recent", label: t("groups.recent"), items: recentItems(recentSearches), headingAction: { label: t("clearRecent"), onClick: clear } });
    }
    groups.push({ id: "suggested", label: t("groups.suggested"), items: suggestedQuickActions(t, bindings, commandContext) });
    return { groups, searching: false, failed: false, retry: () => undefined, retrying: false, noResults: false, showHint: recentSearches.length === 0 };
  }

  const groups: PaletteGroup[] = [{ id: "quick", label: t("groups.quickActions"), items: matchQuickActions(trimmed, t, bindings, commandContext) }];
  // While a newer search loads, the previous results stay up instead of flickering away.
  if (search.data && debounced.length >= MIN_QUERY_LENGTH) {
    groups.push(...resultGroups(search.data, t));
  }
  const visibleGroups = groups.filter((group) => group.items.length > 0);
  const searching = debounced !== trimmed || search.isFetching;

  return {
    groups: visibleGroups,
    searching,
    failed: search.isError && !searching,
    retry: () => void search.refetch(),
    retrying: search.isFetching,
    noResults: !searching && !search.isError && visibleGroups.length === 0,
    showHint: false,
  };
}

function recentItems(searches: string[]): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const search of searches) {
    items.push({ id: `recent:${search}`, title: search, icon: History, choice: { kind: "recentSearch", query: search } });
  }
  return items;
}

function resultGroups(results: SearchResults, t: TFunction): PaletteGroup[] {
  return [
    { id: "tickets", label: t("groups.tickets"), items: ticketItems(results, t) },
    { id: "messages", label: t("groups.messages"), items: messageItems(results, t) },
    { id: "customers", label: t("groups.customers"), items: customerItems(results) },
    { id: "articles", label: t("groups.articles"), items: articleItems(results) },
    { id: "savedReplies", label: t("groups.savedReplies"), items: savedReplyItems(results) },
    { id: "team", label: t("groups.team"), items: agentItems(results) },
  ];
}

function ticketItems(results: SearchResults, t: TFunction): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.tickets) {
    const subtitle = hit.subtitle ? t("hit.ticket", { number: hit.number, subtitle: hit.subtitle }) : t("hit.ticketNoSubtitle", { number: hit.number });
    items.push({
      id: `ticket:${hit.id}`,
      title: hit.title,
      excerpt: hit.excerpt,
      subtitle,
      icon: Ticket,
      choice: { kind: "navigate", path: ticketPath(hit.id, hit.status, hit.snoozedUntil) },
    });
  }
  return items;
}

function messageItems(results: SearchResults, t: TFunction): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.messages) {
    items.push({
      id: `message:${hit.id}`,
      title: hit.title,
      excerpt: hit.excerpt,
      subtitle: t("hit.message", { number: hit.ticketNumber, author: hit.subtitle ?? "" }),
      icon: MessageSquare,
      choice: { kind: "navigate", path: ticketPath(hit.ticketId, hit.ticketStatus, hit.ticketSnoozedUntil) },
    });
  }
  return items;
}

function customerItems(results: SearchResults): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.customers) {
    items.push({
      id: `customer:${hit.id}`,
      title: hit.title,
      subtitle: hit.subtitle,
      avatarName: hit.title,
      choice: { kind: "navigate", path: `/people/customers/${hit.id}` },
    });
  }
  return items;
}

function articleItems(results: SearchResults): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.articles) {
    items.push({
      id: `article:${hit.id}`,
      title: hit.title,
      excerpt: hit.excerpt,
      subtitle: hit.subtitle,
      icon: FileText,
      choice: { kind: "navigate", path: `/kb/articles/${hit.id}` },
    });
  }
  return items;
}

function savedReplyItems(results: SearchResults): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.savedReplies) {
    items.push({
      id: `saved-reply:${hit.id}`,
      title: hit.title,
      excerpt: hit.excerpt,
      icon: MessageSquareText,
      choice: { kind: "savedReply", name: hit.title, body: hit.body },
    });
  }
  return items;
}

function agentItems(results: SearchResults): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const hit of results.agents) {
    items.push({
      id: `agent:${hit.id}`,
      title: hit.title,
      subtitle: hit.subtitle,
      avatarName: hit.title,
      choice: { kind: "navigate", path: "/people/staff/agents" },
    });
  }
  return items;
}
