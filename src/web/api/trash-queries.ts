import { useMutation, useQueryClient, type InfiniteData, type QueryClient, type QueryKey } from "@tanstack/react-query";
import type { Id, TrashKind } from "../../shared/types";
import type { ListPage } from "../../shared/pages";
import { api } from "./index";
import { automationKeys } from "./automation-queries";
import { keys, type TrashItemRef } from "./queries";

/** Moving a record to Trash: it leaves the loaded lists straight away, and comes back if the move fails. */

interface Identified {
  id: Id;
}

/** A loaded list as the cache holds it: plain, or the pages fetched so far. */
type CachedRecords = Identified[] | InfiniteData<ListPage<Identified>>;

/** The loaded lists a kind's records show in. An extension's own kinds have none here; they leave their list when it refreshes. */
function listsShowing(kind: TrashKind): QueryKey | null {
  switch (kind) {
    case "conversation":
      return ["tickets", "list"];
    case "article":
      return ["kb", "articles"];
    case "customer":
      return ["customers", "list"];
    case "savedReply":
      return keys.savedReplies;
    case "tag":
      return keys.tags;
    case "team":
      return keys.teams;
    case "agent":
      return keys.agents;
    case "webhookEndpoint":
      return keys.webhookEndpoints;
    case "automationRule":
      return automationKeys.rules;
    default:
      return null;
  }
}

function withoutRecord(records: CachedRecords, id: Id): CachedRecords {
  if (Array.isArray(records)) {
    return records.filter((record) => record.id !== id);
  }
  const isListed = records.pages.some((page) => page.items.some((record) => record.id === id));
  if (!isListed) {
    return records;
  }
  const pages: Array<ListPage<Identified>> = [];
  for (const page of records.pages) {
    pages.push({ items: page.items.filter((record) => record.id !== id), total: page.total - 1 });
  }
  return { ...records, pages };
}

type RecordsSnapshot = Array<[QueryKey, CachedRecords | undefined]>;

/** Takes the record out of its loaded lists. Returns them as they were, to put back if the move fails. */
async function takeOutOfLists(queryClient: QueryClient, item: TrashItemRef): Promise<RecordsSnapshot> {
  const queryKey = listsShowing(item.kind);
  if (!queryKey) {
    return [];
  }
  await queryClient.cancelQueries({ queryKey });
  const snapshot = queryClient.getQueriesData<CachedRecords>({ queryKey });
  for (const [listKey, records] of snapshot) {
    if (records) {
      queryClient.setQueryData(listKey, withoutRecord(records, item.id));
    }
  }
  return snapshot;
}

/**
 * Moves a record to Trash. A Trash action reaches many lists at once (a
 * trashed agent's tickets become unassigned, a trashed tag leaves its
 * tickets), so every loaded query refreshes. Not awaited, so the screen can
 * say it's done as soon as the server answers.
 */
export function useMoveToTrash() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: TrashItemRef) => api.moveToTrash(item.kind, item.id),
    onMutate: async (item) => ({ snapshot: await takeOutOfLists(queryClient, item) }),
    onError: (_error, _item, context) => {
      for (const [listKey, records] of context?.snapshot ?? []) {
        queryClient.setQueryData(listKey, records);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries();
    },
  });
}
