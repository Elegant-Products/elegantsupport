import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** Trash: the same five calls for every kind of record. */
export const trashApi: Pick<ApiClient, "moveToTrash" | "restoreFromTrash" | "deleteForever" | "listTrash" | "restoreAllFromTrash"> = {
  moveToTrash: () => notBuilt("moveToTrash"),
  restoreFromTrash: () => notBuilt("restoreFromTrash"),
  deleteForever: () => notBuilt("deleteForever"),
  listTrash: () => notBuilt("listTrash"),
  restoreAllFromTrash: () => notBuilt("restoreAllFromTrash"),
};
