import * as data from "./automation-fixtures";

/** The mock's business hours and automations, kept apart from the main store so the feature reads as one piece. */
export const automationStore = {
  businessHours: structuredClone(data.businessHours),
};
