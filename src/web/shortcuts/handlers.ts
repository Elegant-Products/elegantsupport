import { useEffect, useRef } from "react";
import { createHandlerStack, type HandlerStack } from "../lib/handler-stack";

/**
 * What each shortcut action does right now. Screens register a handler while
 * they are on screen; when several register the same action, the one mounted
 * last runs, and unmounting removes only its own handler.
 */

const stacks = new Map<string, HandlerStack<() => void>>();

function stackFor(actionId: string): HandlerStack<() => void> {
  let stack = stacks.get(actionId);
  if (!stack) {
    stack = createHandlerStack<() => void>();
    stacks.set(actionId, stack);
  }
  return stack;
}

/** Adds a handler for an action and returns the function that removes it. */
export function registerShortcutHandler(actionId: string, handler: () => void): () => void {
  return stackFor(actionId).push(handler);
}

export function hasShortcutHandler(actionId: string): boolean {
  return stackFor(actionId).current() !== undefined;
}

/** Runs an action the same way its shortcut would. Returns false when nothing on screen handles it. */
export function runShortcutAction(actionId: string): boolean {
  const handler = stackFor(actionId).current();
  if (!handler) {
    return false;
  }
  handler();
  return true;
}

/** Runs `handler` when the action's shortcut is pressed, while this component is mounted and `enabled`. */
export function useShortcut(actionId: string, handler: () => void, enabled = true): void {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    return registerShortcutHandler(actionId, () => handlerRef.current());
  }, [actionId, enabled]);
}
