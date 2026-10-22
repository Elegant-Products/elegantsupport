import type { Agent, Mailbox, SavedReply, Tag, Team } from "../../../../shared/types";
import { useAgents, useMailboxes, useSavedReplies, useTags, useTeams } from "../../../api/queries";

/** Everything a rule can name, so the list can write each rule out and the editor can offer the choices. */
export interface RuleLookups {
  mailboxes: Mailbox[];
  tags: Tag[];
  agents: Agent[];
  teams: Team[];
  savedReplies: SavedReply[];
}

interface RuleLookupsState {
  data: RuleLookups | null;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
}

/** Loads the five lists together; `data` is set once all of them have arrived. */
export function useRuleLookups(): RuleLookupsState {
  const mailboxes = useMailboxes();
  const tags = useTags();
  const agents = useAgents();
  const teams = useTeams();
  const savedReplies = useSavedReplies();
  const queries = [mailboxes, tags, agents, teams, savedReplies];

  function refetch() {
    for (const query of queries) {
      if (query.isError) {
        void query.refetch();
      }
    }
  }

  let data: RuleLookups | null = null;
  if (mailboxes.data && tags.data && agents.data && teams.data && savedReplies.data) {
    data = { mailboxes: mailboxes.data, tags: tags.data, agents: agents.data, teams: teams.data, savedReplies: savedReplies.data };
  }
  return {
    data,
    isPending: queries.some((query) => query.isPending),
    isError: queries.some((query) => query.isError),
    isFetching: queries.some((query) => query.isFetching),
    refetch,
  };
}
