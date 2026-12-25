import { useEffect, useRef, useState } from "react";
import type { WidgetArticleSummary, WidgetCollection } from "../../shared/types";
import { useDebouncedValue } from "../lib/use-debounced-value";
import type { WidgetSource } from "./widget-source";

/**
 * Loading the widget's content from its source, for the steps. Small on purpose:
 * widget.js leaves React Query out of the bundle.
 */

/** Suggestions wait until the customer stops typing for this long. */
const SUGGEST_AFTER_MS = 250;

export interface Suggestions {
  /** The question they answer; empty for the most read ones. */
  question: string;
  articles: WidgetArticleSummary[];
  /** The last try failed, so there are none to show. */
  failed: boolean;
}

const NO_SUGGESTIONS: Suggestions = { question: "", articles: [], failed: false };

/** Articles for what the customer is typing, the most read ones before they type. The previous ones stay while the next load; a failure clears them, since they'd answer an older question. */
export function useArticleSuggestions(source: WidgetSource, question: string, enabled: boolean): Suggestions {
  const settledQuestion = useDebouncedValue(question.trim(), SUGGEST_AFTER_MS);
  const [suggestions, setSuggestions] = useState<Suggestions>(NO_SUGGESTIONS);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let current = true;
    source.suggestArticles(settledQuestion).then(
      (articles) => {
        if (current) {
          setSuggestions({ question: settledQuestion, articles, failed: false });
        }
      },
      () => {
        if (current) {
          setSuggestions({ question: settledQuestion, articles: [], failed: true });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [source, settledQuestion, enabled]);

  if (!enabled) {
    return NO_SUGGESTIONS;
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

export type Collections = Loading<WidgetCollection[]> & { retry: () => void };

/** The help centre's collections, loaded the first time Help shows and kept after that. */
export function useCollections(source: WidgetSource, needed: boolean): Collections {
  const [result, setResult] = useState<Loading<WidgetCollection[]>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const loadedFrom = useRef<WidgetSource | null>(null);

  useEffect(() => {
    if (!needed || loadedFrom.current === source) {
      return;
    }
    let current = true;
    setResult({ state: "loading" });
    source.listCollections().then(
      (data) => {
        if (current) {
          loadedFrom.current = source;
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
  }, [source, needed, attempt]);

  return { ...result, retry: () => setAttempt((count) => count + 1) };
}
