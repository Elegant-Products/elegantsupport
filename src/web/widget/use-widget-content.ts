import { useEffect, useState } from "react";
import type { WidgetArticleSummary } from "../../shared/types";
import { useDebouncedValue } from "../lib/use-debounced-value";
import type { WidgetSource } from "./widget-source";

/**
 * Loading the widget's content from its source, for the steps. Small on purpose:
 * widget.js leaves React Query out of the bundle.
 */

/** Suggestions wait until the customer stops typing for this long. */
const SUGGEST_AFTER_MS = 250;

export interface Suggestions {
  articles: WidgetArticleSummary[];
  /** The last try failed, so there are none to show. */
  failed: boolean;
}

/** Articles for what the customer is typing, the most read ones before they type. The previous ones stay while the next load; a failure clears them, since they'd answer an older question. */
export function useArticleSuggestions(source: WidgetSource, question: string, enabled: boolean): Suggestions {
  const settledQuestion = useDebouncedValue(question.trim(), SUGGEST_AFTER_MS);
  const [suggestions, setSuggestions] = useState<Suggestions>({ articles: [], failed: false });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let current = true;
    source.suggestArticles(settledQuestion).then(
      (articles) => {
        if (current) {
          setSuggestions({ articles, failed: false });
        }
      },
      () => {
        if (current) {
          setSuggestions({ articles: [], failed: true });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [source, settledQuestion, enabled]);

  if (!enabled) {
    return { articles: [], failed: false };
  }
  return suggestions;
}

export type Loading<Data> = { state: "loading" } | { state: "failed"; error: unknown } | { state: "loaded"; data: Data };

/** Runs `load` once, and again on retry(). */
export function useLoad<Data>(load: () => Promise<Data>): { result: Loading<Data>; retry: () => void } {
  const [result, setResult] = useState<Loading<Data>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setResult({ state: "loading" });
    load().then(
      (data) => {
        if (current) {
          setResult({ state: "loaded", data });
        }
      },
      (error: unknown) => {
        if (current) {
          setResult({ state: "failed", error });
        }
      },
    );
    return () => {
      current = false;
    };
    // `load` is a new function on every render; only a retry runs it again.
  }, [attempt]);

  return { result, retry: () => setAttempt((count) => count + 1) };
}
