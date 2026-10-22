import type { InTrash, TrashRecords } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Trash: the same five calls for every kind of record. */

function itemPath(kind: string, id: string): string {
  return `/trash/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`;
}

export const trashApi: Pick<ApiClient, "moveToTrash" | "restoreFromTrash" | "deleteForever" | "listTrash" | "restoreAllFromTrash"> = {
  moveToTrash: (kind, id) => requestJson<void>("PUT", itemPath(kind, id)),
  restoreFromTrash: (kind, id) => requestJson<void>("POST", `${itemPath(kind, id)}/restore`),
  deleteForever: (kind, id) => requestJson<void>("DELETE", itemPath(kind, id)),
  listTrash: <Kind extends keyof TrashRecords>(kind: Kind) => requestJson<Array<InTrash<TrashRecords[Kind]>>>("GET", `/trash/${encodeURIComponent(kind)}`),
  restoreAllFromTrash: (kind) => requestJson<void>("POST", `/trash/${encodeURIComponent(kind)}/restore-all`),
};
