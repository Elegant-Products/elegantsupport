import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** People: agents, roles, teams and customers. */
export const peopleApi: Pick<
  ApiClient,
  "listAgents" | "inviteAgent" | "updateAgentRole" | "listRoles" | "listTeams" | "saveTeam" | "listCustomers" | "getCustomer" | "listCustomerTickets"
> = {
  listAgents: () => notBuilt("listAgents"),
  inviteAgent: () => notBuilt("inviteAgent"),
  updateAgentRole: () => notBuilt("updateAgentRole"),
  listRoles: () => notBuilt("listRoles"),
  listTeams: () => notBuilt("listTeams"),
  saveTeam: () => notBuilt("saveTeam"),
  listCustomers: () => notBuilt("listCustomers"),
  getCustomer: () => notBuilt("getCustomer"),
  listCustomerTickets: () => notBuilt("listCustomerTickets"),
};
