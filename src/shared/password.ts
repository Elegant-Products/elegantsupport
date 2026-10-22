/**
 * The rules a new password has to meet. Sign-up and Settings → Profile show
 * them as a checklist while the person types, and the Worker checks them
 * again, so both accept the same passwords.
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

export function meetsPasswordRules(password: string): boolean {
  for (const rule of checkPasswordRules(password)) {
    if (!rule.met) {
      return false;
    }
  }
  return true;
}
