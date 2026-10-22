import { useParams, useSearchParams } from "react-router";
import type { TicketFilter } from "../../../shared/types";
import { readView } from "./links";

/** The view and filters the inbox URL describes, so a link opens exactly the same list. */
export function useInboxFilter(): TicketFilter {
  const params = useParams();
  const [searchParams] = useSearchParams();
  return {
    view: readView(params.view),
    mailboxId: searchParams.get("mailbox") ?? undefined,
    tagId: searchParams.get("tag") ?? undefined,
    search: searchParams.get("search") ?? undefined,
  };
}
