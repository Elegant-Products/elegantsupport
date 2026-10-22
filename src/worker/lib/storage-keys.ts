/**
 * Where each kind of file lives in the FILES bucket (R2). Every key starts with the
 * workspace's id. The seed script uses these too, to put the demo's files in place.
 */

/** Files on messages, served only to signed-in members of the workspace. */
export function attachmentStorageKey(workspaceId: string, attachmentId: string): string {
  return `${workspaceId}/attachments/${attachmentId}`;
}

/** Images in articles, replies, logos and photos, public by their address. */
export function imageStorageKey(workspaceId: string, imageName: string): string {
  return `${workspaceId}/images/${imageName}`;
}

/** Inbound email as it arrived. */
export function originalEmailStorageKey(workspaceId: string, emailId: string): string {
  return `${workspaceId}/emails/${emailId}.eml`;
}
