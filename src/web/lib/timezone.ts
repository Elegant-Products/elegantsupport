/** The timezone this browser is in, as a new workspace's starting timezone. It can be changed in Settings → Workspace. */
export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
