// Pravila lozinke u aplikaciji moraju se poklapati sa serverom (server/src/auth/password.ts) za iste primjere.
import { passwordRuleStatus, passwordsValid, SERVER_RULE_KEY } from '@/profile/password-rules';

describe('pravila lozinke', () => {
  it('ispravna lozinka ispunjava sva pravila, a poklapanje je potrebno', () => {
    expect(Object.values(passwordRuleStatus('Abcdefgh1!')).every(Boolean)).toBe(true);
    expect(passwordsValid('Abcdefgh1!', 'Abcdefgh1!')).toBe(true);
    expect(passwordsValid('Abcdefgh1!', 'Abcdefgh1?')).toBe(false);
  });

  it('kratka, bez velikog slova, bez cifre, bez posebnog znaka i ponovljen jedan znak', () => {
    expect(passwordRuleStatus('abc').length).toBe(false);
    expect(passwordRuleStatus('abcdefghij').upper).toBe(false);
    expect(passwordRuleStatus('Abcdefghij').digit).toBe(false);
    expect(passwordRuleStatus('Abcdefghi1').special).toBe(false);
    expect(passwordRuleStatus('aaaaaaaaaa').notRepeated).toBe(false);
  });

  it('svaki kod pravila sa servera ima odgovarajuće pravilo u aplikaciji', () => {
    expect(Object.keys(SERVER_RULE_KEY).sort()).toEqual(
      ['auth.password_needs_digit', 'auth.password_needs_lower', 'auth.password_needs_special', 'auth.password_needs_upper', 'auth.password_repeated', 'auth.password_too_short'].sort()
    );
  });
});
