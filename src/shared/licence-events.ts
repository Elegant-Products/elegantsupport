/**
 * The ticket events about a store licence ("licenceKeyCopied", "licenceExtended"…). Their eventDetail holds
 * this as JSON, so each reader gets the sentence in their own language and date format.
 */
export interface LicenceEventDetail {
  /** The licence's product and plan, like "Lumen Forms Pro Business". */
  licence: string;
  /** The key's last four characters. Never the whole key. */
  keyEnding: string;
  /** Set for "licenceSiteRemoved": the site's address. */
  site?: string;
  /** Set for "licenceExtended": when it expired before, and when it does now. */
  oldExpiry?: string;
  newExpiry?: string;
}

export function writeLicenceEvent(detail: LicenceEventDetail): string {
  return JSON.stringify(detail);
}

export function readLicenceEvent(eventDetail: string | null): LicenceEventDetail {
  return JSON.parse(eventDetail ?? "{}") as LicenceEventDetail;
}
