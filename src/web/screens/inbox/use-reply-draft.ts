import { useEffect, useRef, useState } from "react";
import type { Id, ReplyDraft, ReplyDraftInput } from "../../../shared/types";
import { useSaveReplyDraft } from "../../api/queries";

/** How long the agent stops typing before the draft is saved. */
const SAVE_AFTER_MS = 800;

function inputOf(draft: ReplyDraft | null): ReplyDraftInput {
  if (draft === null) {
    return { kind: "reply", body: "" };
  }
  return { kind: draft.kind, body: draft.body };
}

/** An empty box is no draft, whether it's set to Reply or Note. */
function isSameDraft(one: ReplyDraftInput, other: ReplyDraftInput): boolean {
  if (one.body.trim() === "" && other.body.trim() === "") {
    return true;
  }
  return one.kind === other.kind && one.body === other.body;
}

/**
 * What the composer holds, saved to the server as the agent writes and once more when
 * they leave the ticket. When the saved draft changes elsewhere, as when an app connected
 * over MCP writes one, it shows here, unless the agent has typed something not saved yet:
 * their words are never replaced under them.
 */
export function useReplyDraftText(ticketId: Id, savedDraft: ReplyDraft | null) {
  const [draft, setDraft] = useState(() => inputOf(savedDraft));
  const saveDraft = useSaveReplyDraft(ticketId);
  const lastSaved = useRef(draft);
  const latest = useRef(draft);
  latest.current = draft;

  function saveNow() {
    if (isSameDraft(latest.current, lastSaved.current)) {
      return;
    }
    lastSaved.current = latest.current;
    saveDraft.mutate(latest.current);
  }
  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;

  useEffect(() => {
    const incoming = inputOf(savedDraft);
    if (isSameDraft(incoming, lastSaved.current)) {
      return;
    }
    const nothingUnsaved = isSameDraft(latest.current, lastSaved.current);
    lastSaved.current = incoming;
    if (nothingUnsaved) {
      setDraft(incoming);
    }
  }, [savedDraft]);

  useEffect(() => {
    const timer = setTimeout(() => saveNowRef.current(), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    return () => saveNowRef.current();
  }, []);

  return {
    body: draft.body,
    kind: draft.kind,
    setBody: (body: string) => setDraft((current) => ({ ...current, body })),
    setKind: (kind: ReplyDraftInput["kind"]) => setDraft((current) => ({ ...current, kind })),
    /** Adds text after what's there, like a saved reply. */
    append: (text: string) =>
      setDraft((current) => {
        const body = current.body.trim() === "" ? text : `${current.body}\n\n${text}`;
        return { ...current, body };
      }),
    saveFailed: saveDraft.isError,
  };
}
