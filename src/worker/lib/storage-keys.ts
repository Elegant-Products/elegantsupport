/**
 * Where each kind of file lives in the FILES bucket (R2). Every key starts with the
 * workspace's id. The seed script uses these too, to put the demo's files in place.
 */

/** Everything the workspace keeps in the bucket, for deleting a deleted workspace's files. */
export function workspaceStoragePrefix(workspaceId: string): string {
  return `${workspaceId}/`;
}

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

/** Everything one data export keeps: the finished archive, and the archive's files while it is made. */
export function dataExportStoragePrefix(workspaceId: string, exportId: string): string {
  return `${workspaceId}/exports/${exportId}/`;
}

/** The finished archive, served only to members who may export data. */
export function dataExportArchiveKey(workspaceId: string, exportId: string): string {
  return `${dataExportStoragePrefix(workspaceId, exportId)}archive.zip`;
}

/** The archive's files one by one, written by the export's jobs and put together at the end. */
export function dataExportPiecesPrefix(workspaceId: string, exportId: string): string {
  return `${dataExportStoragePrefix(workspaceId, exportId)}pieces/`;
}

/** One of the archive's files: its ZIP entry, header and compressed bytes, by its place in the archive. */
export function dataExportPieceKey(workspaceId: string, exportId: string, index: number): string {
  return `${dataExportPiecesPrefix(workspaceId, exportId)}${String(index).padStart(5, "0")}`;
}
