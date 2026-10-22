/** A new record id: the record's prefix (like "tk" for a ticket) and 32 random hex characters. */
export function newId(prefix: string): string {
  const random = crypto.randomUUID().replaceAll("-", "");
  return `${prefix}_${random}`;
}
