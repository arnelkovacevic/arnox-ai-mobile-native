// Pravila za lozinku u aplikaciji: ista kao na serveru (server/src/auth/password.ts). Koriste se za prikaz
// ispunjenih pravila dok korisnik kuca. Server ostaje odlučujući.
export const PASSWORD_RULES = ['length', 'lower', 'upper', 'digit', 'special', 'notRepeated'] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

export function passwordRuleStatus(password: string): Record<PasswordRule, boolean> {
  return {
    length: password.length >= 10,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
    notRepeated: password.length > 0 && new Set(password).size > 1,
  };
}

// Pravila su ispunjena kad su sva zelena i lozinke se poklapaju.
export function passwordsValid(password: string, confirm: string): boolean {
  const status = passwordRuleStatus(password);
  return PASSWORD_RULES.every((r) => status[r]) && password === confirm;
}

// Ključ poruke za pravilo koje serveru nedostaje (server kod auth.password_*).
export const SERVER_RULE_KEY: Record<string, PasswordRule> = {
  'auth.password_too_short': 'length',
  'auth.password_needs_lower': 'lower',
  'auth.password_needs_upper': 'upper',
  'auth.password_needs_digit': 'digit',
  'auth.password_needs_special': 'special',
  'auth.password_repeated': 'notRepeated',
};
