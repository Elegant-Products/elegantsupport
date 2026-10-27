import { ApiError } from "../api/client";

/** Checks and focus helpers that every form shares. */

export { isValidEmail } from "../../shared/email";

export function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const FIRST_SERVER_ERROR = 500;

/**
 * What to show for a failed call. A failure the user can act on keeps its own
 * message: the Worker's "already on your team", "no connection", "too many
 * requests". A server fault (5xx) and anything that isn't an ApiError gets the
 * caller's `fallback`, which says what was being done ("Couldn't save the
 * article…"). Null when there is no error, so `errorMessage(mutation.error, …)`
 * can go straight into a prop.
 */
export function errorMessage(error: unknown, fallback: string): string | null {
  if (error === null || error === undefined) {
    return null;
  }
  const isServerFault = error instanceof ApiError && error.status >= FIRST_SERVER_ERROR;
  if (error instanceof ApiError && !isServerFault) {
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
