import { ApiError } from "../api/client";

/** Checks and focus helpers that every form shares. */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A subdomain such as help.example.com: at least three labels, letters, digits and hyphens. */
const HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,}$/i;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidHostname(value: string): boolean {
  return HOSTNAME_PATTERN.test(value.trim());
}

/**
 * What to show for a failed call: the API's own message when it sent one (for
 * example "already on your team"), otherwise the fallback. Null when there is
 * no error, so `errorMessage(mutation.error, …)` can go straight into a prop.
 */
export function errorMessage(error: unknown, fallback: string): string | null {
  if (error === null || error === undefined) {
    return null;
  }
  if (error instanceof ApiError) {
    return error.message;
  }
  return fallback;
}

const NOT_FOUND = 404;

/** True when the API answered that the thing asked for doesn't exist (or was deleted). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === NOT_FOUND;
}

/**
 * A failed save's message, split by where it belongs: an error with
 * `fieldStatus` (such as 409 "that name is taken") goes under the field it is
 * about, any other under the form.
 */
export function splitSaveError(error: unknown, fieldStatus: number, fallback: string): { fieldError: string | null; formError: string | null } {
  const message = errorMessage(error, fallback);
  const belongsToField = error instanceof ApiError && error.status === fieldStatus;
  if (belongsToField) {
    return { fieldError: message, formError: null };
  }
  return { fieldError: null, formError: message };
}

/** True when any field has an error message. */
export function hasErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean);
}

export function focusField(fieldId: string): void {
  document.getElementById(fieldId)?.focus();
}

type FieldErrors<Field extends string> = Partial<Record<Field, string | null>>;

/** The first field that has an error. `fieldIds` lists the fields in the order they appear on screen. */
function firstErrorField<Field extends string>(fieldIds: Record<Field, string>, errors: FieldErrors<Field>): Field | null {
  const fields = Object.keys(fieldIds) as Field[];
  for (const field of fields) {
    if (errors[field]) {
      return field;
    }
  }
  return null;
}

/** Focuses the first field with an error. */
export function focusFirstError<Field extends string>(fieldIds: Record<Field, string>, errors: FieldErrors<Field>): void {
  const field = firstErrorField(fieldIds, errors);
  if (field) {
    focusField(fieldIds[field]);
  }
}
