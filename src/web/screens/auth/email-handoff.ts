/**
 * The email someone typed on one account page, handed to the next (Sign in →
 * Forgot password, Reset password → Sign in) so they needn't type it again.
 * It travels in the router's state, never in the address.
 */
export interface EmailHandoff {
  email: string;
}

export function handOverEmail(email: string): EmailHandoff {
  return { email: email.trim() };
}

/** The email handed over by the previous page, or "" when there isn't one. */
export function handedOverEmail(state: unknown): string {
  if (typeof state !== "object" || state === null || !("email" in state)) {
    return "";
  }
  const email = state.email;
  if (typeof email !== "string") {
    return "";
  }
  return email;
}
