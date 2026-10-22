import type { Id, InTrash, TrashKind, TrashRecords } from "../../../shared/types";
import { daysLeftInTrash } from "../../../shared/trash";
import { ApiError } from "../client";
import { notFound } from "./store";

/**
 * Trash in the mock. Each kind registers where its records live and what
 * follows them in and out of Trash; moving, restoring, deleting and listing
 * then work the same way for every kind. An extension's mock registers its
 * own kinds here too.
 */

interface Trashable {
  id: Id;
  trashedAt: string | null;
}

export interface MockTrashKind<Item extends Trashable = Trashable> {
  /** Every record of the kind, in Trash or not. */
  records(): Item[];
  /** Throws an ApiError when this record can't go to Trash. */
  checkCanTrash?(item: Item): void;
  /** Runs after the record goes to Trash, for the links that follow it. */
  afterTrash?(item: Item): void;
  /** Runs after the record comes back from Trash. */
  afterRestore?(item: Item): void;
  /** Removes the record for good, with whatever still links to it. */
  deleteForever(item: Item): void;
}

const kinds = new Map<TrashKind, MockTrashKind>();

export function registerMockTrashKind<Kind extends TrashKind>(kind: Kind, handlers: MockTrashKind<TrashRecords[Kind]>): void {
  kinds.set(kind, handlers);
}

export function isTrashed(item: Trashable): boolean {
  return item.trashedAt !== null;
}

/** The records that aren't in Trash: what every normal list, count and search works from. */
export function notTrashed<Item extends Trashable>(items: Item[]): Item[] {
  const kept: Item[] = [];
  for (const item of items) {
    if (!isTrashed(item)) {
      kept.push(item);
    }
  }
  return kept;
}

function handlersFor(kind: TrashKind): MockTrashKind {
  const handlers = kinds.get(kind);
  if (!handlers) {
    throw new ApiError("This kind of item can't go to Trash here.", 404);
  }
  return handlers;
}

function findIn(handlers: MockTrashKind, id: Id): Trashable {
  return handlers.records().find((item) => item.id === id) ?? notFound("item");
}

function trashedIn(handlers: MockTrashKind): Trashable[] {
  const trashed: Trashable[] = [];
  for (const item of handlers.records()) {
    if (isTrashed(item)) {
      trashed.push(item);
    }
  }
  return trashed;
}

/** Deletes for good whatever has been in Trash longer than the retention period. */
function purgeExpired(handlers: MockTrashKind): void {
  const now = Date.now();
  for (const item of trashedIn(handlers)) {
    if (item.trashedAt !== null && daysLeftInTrash(item.trashedAt, now) === 0) {
      handlers.deleteForever(item);
    }
  }
}

function newestTrashedFirst(a: Trashable, b: Trashable): number {
  return (b.trashedAt ?? "").localeCompare(a.trashedAt ?? "");
}

export function moveToTrash(kind: TrashKind, id: Id): void {
  const handlers = handlersFor(kind);
  const item = findIn(handlers, id);
  if (isTrashed(item)) {
    return;
  }
  handlers.checkCanTrash?.(item);
  item.trashedAt = new Date().toISOString();
  handlers.afterTrash?.(item);
}

function restore(handlers: MockTrashKind, item: Trashable): void {
  item.trashedAt = null;
  handlers.afterRestore?.(item);
}

export function restoreFromTrash(kind: TrashKind, id: Id): void {
  const handlers = handlersFor(kind);
  const item = findIn(handlers, id);
  if (!isTrashed(item)) {
    return;
  }
  restore(handlers, item);
}

export function restoreAllFromTrash(kind: TrashKind): void {
  const handlers = handlersFor(kind);
  for (const item of trashedIn(handlers)) {
    restore(handlers, item);
  }
}

export function deleteForever(kind: TrashKind, id: Id): void {
  const handlers = handlersFor(kind);
  const item = findIn(handlers, id);
  if (!isTrashed(item)) {
    throw new ApiError("Only items in Trash can be deleted for good. Move it to Trash first.", 409);
  }
  handlers.deleteForever(item);
}

export function listTrash<Kind extends TrashKind>(kind: Kind): Array<InTrash<TrashRecords[Kind]>> {
  const handlers = handlersFor(kind);
  purgeExpired(handlers);
  // registerMockTrashKind ties each kind to its own record type, and trashedIn keeps only records in Trash.
  return trashedIn(handlers).sort(newestTrashedFirst) as Array<InTrash<TrashRecords[Kind]>>;
}
