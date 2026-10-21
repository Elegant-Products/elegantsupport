import { useEffect, useRef } from "react";
import { createHandlerStack } from "../../lib/handler-stack";

/**
 * Lets other parts of the app (the command palette) add text to the reply
 * being written in the open ticket. The composer registers itself while it
 * is on screen.
 */

const inserters = createHandlerStack<(text: string) => void>();

/** Adds the text to the open ticket's reply. Returns false when no ticket is open. */
export function insertIntoOpenReply(text: string): boolean {
  const insert = inserters.current();
  if (!insert) {
    return false;
  }
  insert(text);
  return true;
}

/** Called by the composer, so insertIntoOpenReply reaches it. */
export function useReplyInserter(insert: (text: string) => void): void {
  const insertRef = useRef(insert);

  useEffect(() => {
    insertRef.current = insert;
  });

  useEffect(() => inserters.push((text) => insertRef.current(text)), []);
}
