import { ApiError } from "../api";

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

/** The API's own message when it sent one (for example "already on your team"), otherwise the fallback. */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return fallback;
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
export function firstErrorField<Field extends string>(fieldIds: Record<Field, string>, errors: FieldErrors<Field>): Field | null {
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
