/** @jest-environment node */
import { authErrorKey, checkLoginInput } from '@/chat/auth-state';

describe('unos za prijavu', () => {
  it('prazno polje ili neispravan e-mail se odbijaju prije slanja', () => {
    expect(checkLoginInput('', 'x')).toEqual({ ok: false, reason: 'empty' });
    expect(checkLoginInput('a@b.cc', '')).toEqual({ ok: false, reason: 'empty' });
    expect(checkLoginInput('nije-mail', 'x')).toEqual({ ok: false, reason: 'email' });
    expect(checkLoginInput('  arnel@example.com ', 'lozinka')).toEqual({ ok: true });
  });
});

describe('greške prijave', () => {
  it('pogrešni podaci i nepostojeći e-mail imaju isti ključ poruke', () => {
    expect(authErrorKey('invalid')).toBe('loginInvalid');
  });
  it('ograničenje, mreža i nepoznato se mapiraju na svoje ključeve', () => {
    expect(authErrorKey('rate_limited')).toBe('loginRateLimited');
    expect(authErrorKey('network')).toBe('testUnreachable');
    expect(authErrorKey('timeout')).toBe('testTimeout');
    expect(authErrorKey('bad-url')).toBe('loginNoServer');
    expect(authErrorKey('server')).toBe('errorGeneric');
  });
});
