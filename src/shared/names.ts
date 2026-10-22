/**
 * Teams, roles and tags need unique names, ignoring case, and a record in Trash still
 * holds its name: restoring it must never create a second "Billing". The mock and the
 * Worker both ask this, then word the refusal their own way.
 */

export interface NamedRecord {
  id: string;
  name: string;
  trashedAt: string | null;
}

/** The record that already has this name, other than the one being saved (`ownId`), or null when the name is free. */
export function findNameClash<Record extends NamedRecord>(records: Record[], name: string, ownId: string | undefined): Record | null {
  const lowerName = name.trim().toLowerCase();
  for (const record of records) {
    const sameName = record.name.toLowerCase() === lowerName;
    if (sameName && record.id !== ownId) {
      return record;
    }
  }
  return null;
}
