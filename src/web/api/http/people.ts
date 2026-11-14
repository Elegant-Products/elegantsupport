import type { Agent, Customer, Role, Team, TicketSummary } from "../../../shared/types";
import type { ApiClient } from "../client";
import { queryString, requestJson } from "./request";
import type { ListPage } from "../../../shared/pages";

/** People: agents, roles, teams and customers. */
export const peopleApi: Pick<
  ApiClient,
  "listAgents" | "inviteAgent" | "updateAgentRole" | "listRoles" | "listTeams" | "saveTeam" | "listCustomers" | "getCustomer" | "listCustomerTickets"
> = {
  listAgents: () => requestJson<Agent[]>("GET", "/agents"),
  inviteAgent: (input) => requestJson<Agent>("POST", "/agents", input),
  updateAgentRole: (agentId, roleId) => requestJson<Agent>("PUT", `/agents/${encodeURIComponent(agentId)}/role`, { roleId }),
  listRoles: () => requestJson<Role[]>("GET", "/roles"),
  listTeams: () => requestJson<Team[]>("GET", "/teams"),
  saveTeam: ({ id, name, description, memberIds }) => {
    const fields = { name, description, memberIds };
    if (id) {
      return requestJson<Team>("PUT", `/teams/${encodeURIComponent(id)}`, fields);
    }
    return requestJson<Team>("POST", "/teams", fields);
  },
  listCustomers: (search, offset) => requestJson<ListPage<Customer>>("GET", `/customers${queryString({ search, offset: String(offset) })}`),
  getCustomer: (customerId) => requestJson<Customer>("GET", `/customers/${encodeURIComponent(customerId)}`),
  listCustomerTickets: (customerId) => requestJson<TicketSummary[]>("GET", `/customers/${encodeURIComponent(customerId)}/tickets`),
};
