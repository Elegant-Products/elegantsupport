import { useState } from "react";
import type { ContactFormField, ContactFormValues } from "../../shared/widget";
import { readVisitorEmail, readVisitorName } from "./visitor-memory";

/**
 * What the customer has typed in the form so far. It lives above the form, so going back,
 * reading an article or enlarging the widget loses nothing. The name and email start as
 * the ones this browser's visitor gave last time.
 */

export interface ContactDraft {
  values: ContactFormValues;
  change: (field: ContactFormField, value: string) => void;
  /** Starts the message with the question they typed, unless they have written one. */
  startWith: (question: string) => void;
  /** The message went: the next one starts empty. */
  clear: () => void;
}

/** `embedKey` is null in the settings preview, which has no visitor to remember. */
export function useContactDraft(embedKey: string | null): ContactDraft {
  const [typed, setTyped] = useState<Partial<ContactFormValues>>({});
  let knownName = "";
  let knownEmail = "";
  if (embedKey !== null) {
    knownName = readVisitorName(embedKey);
    knownEmail = readVisitorEmail(embedKey);
  }
  const values: ContactFormValues = {
    name: typed.name ?? knownName,
    email: typed.email ?? knownEmail,
    subject: typed.subject ?? "",
    message: typed.message ?? "",
  };

  function change(field: ContactFormField, value: string) {
    setTyped((current) => ({ ...current, [field]: value }));
  }

  function startWith(question: string) {
    if (values.message.trim() === "") {
      change("message", question);
    }
  }

  return { values, change, startWith, clear: () => setTyped({}) };
}
