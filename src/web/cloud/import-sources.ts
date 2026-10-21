import type { ImportSource } from "../../shared/types";

/** The helpdesks an import can come from. */

export interface SourceConfig {
  id: ImportSource;
  /** Brand names are not translated. */
  name: string;
  needsSubdomain: boolean;
  /** What follows the subdomain in the account address, for the hint. */
  domain: string | null;
}

export const sources: SourceConfig[] = [
  { id: "helpscout", name: "Help Scout", needsSubdomain: false, domain: null },
  { id: "fluentsupport", name: "FluentSupport", needsSubdomain: false, domain: null },
  { id: "freshdesk", name: "Freshdesk", needsSubdomain: true, domain: "freshdesk.com" },
  { id: "zendesk", name: "Zendesk", needsSubdomain: true, domain: "zendesk.com" },
];

export function findSource(sourceId: ImportSource): SourceConfig {
  for (const source of sources) {
    if (source.id === sourceId) {
      return source;
    }
  }
  throw new Error(`Unknown import source: ${sourceId}`);
}
