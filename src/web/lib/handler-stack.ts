/**
 * A list of handlers where the one added last is the one that runs. Removing
 * a handler removes only that registration, so a screen that unmounts never
 * takes away a handler another screen added after it.
 */
export interface HandlerStack<T> {
  /** Adds a handler and returns the function that removes it again. */
  push: (handler: T) => () => void;
  /** The handler added last, if any. */
  current: () => T | undefined;
}

export function createHandlerStack<T>(): HandlerStack<T> {
  const entries: Array<{ handler: T }> = [];

  function push(handler: T): () => void {
    const entry = { handler };
    entries.push(entry);
    return () => {
      const index = entries.indexOf(entry);
      if (index !== -1) {
        entries.splice(index, 1);
      }
    };
  }

  function current(): T | undefined {
    return entries[entries.length - 1]?.handler;
  }

  return { push, current };
}
