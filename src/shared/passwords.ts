/**
 * What a new password needs. Sign-up, resetting a password and accepting an
 * invite all check the same rules, and the screens tick them off as the
 * person types. The web app and (later) the Worker both use this.
 */

export const MIN_PASSWORD_LENGTH = 10;

export type PasswordRuleId = "length" | "number" | "letter";

export interface PasswordRule {
  id: PasswordRuleId;
  met: boolean;
}

export function checkPasswordRules(password: string): PasswordRule[] {
  return [
    { id: "length", met: password.length >= MIN_PASSWORD_LENGTH },
    { id: "number", met: /\d/.test(password) },
    { id: "letter", met: /[a-z]/i.test(password) },
  ];
}

export function isStrongPassword(password: string): boolean {
  return checkPasswordRules(password).every((rule) => rule.met);
}
