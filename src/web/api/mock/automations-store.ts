import * as data from "./automation-fixtures";

/** The mock's business hours and automations, kept apart from the main store so the feature reads as one piece. */
export const automationStore = {
  businessHours: structuredClone(data.businessHours),
  rules: structuredClone(data.automationRules),
  autoClose: { ...data.autoClose },
  /** Which member of each team got the last round-robin conversation, by team id. */
  lastRoundRobinAgent: new Map<string, string>(Object.entries(data.lastRoundRobinAgents)),
};
