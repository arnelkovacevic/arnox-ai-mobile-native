/** @jest-environment node */
import { AuthApiError, login, logout, me } from '@/api/auth';

type Reply = { status: number; body?: unknown };

// Lažni fetch: vraća zadani odgovor i bilježi zahtjeve (bez mreže).
function fakeFetch(reply: Reply | 'network') {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (reply === 'network') throw new TypeError('network');
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const URL_BASE = 'http://203.0.113.10:8787';

describe('prijava (api)', () => {
  it('šalje e-mail i lozinku u tijelu, ne u URL-u', async () => {
    const original = globalThis.fetch;
    const f = fakeFetch({ status: 200, body: { token: 'tok', expires_at: 1, user: { id: 1, email: 'a@b.cc', is_admin: true } } });
    globalThis.fetch = f.fn;
    try {
      const ok = await login(URL_BASE, 'a@b.cc', 'Lozinka-1-Dobra');
      expect(ok.token).toBe('tok');
      expect(ok.user.isAdmin).toBe(true);
      expect(f.calls[0].url).toBe(`${URL_BASE}/auth/login`);
      expect(f.calls[0].url).not.toContain('Lozinka');
      expect(String(f.calls[0].init.body)).toContain('Lozinka-1-Dobra');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('401 je "invalid", 429 je "rate_limited", mreža je "network"', async () => {
    const original = globalThis.fetch;
    try {
      globalThis.fetch = fakeFetch({ status: 401 }).fn;
      await expect(login(URL_BASE, 'a@b.cc', 'x')).rejects.toMatchObject({ code: 'invalid' });
      globalThis.fetch = fakeFetch({ status: 429 }).fn;
      await expect(login(URL_BASE, 'a@b.cc', 'x')).rejects.toMatchObject({ code: 'rate_limited' });
      globalThis.fetch = fakeFetch('network').fn;
      await expect(login(URL_BASE, 'a@b.cc', 'x')).rejects.toBeInstanceOf(AuthApiError);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('sesija i odjava (api)', () => {
  it('me: 401 znači da sesija ne važi (null)', async () => {
    const original = globalThis.fetch;
    try {
      globalThis.fetch = fakeFetch({ status: 401 }).fn;
      expect(await me(URL_BASE, 'istekao')).toBeNull();
      globalThis.fetch = fakeFetch({ status: 200, body: { user: { id: 2, email: 'b@c.dd', is_admin: false } } }).fn;
      expect(await me(URL_BASE, 'ok')).toEqual({ id: 2, email: 'b@c.dd', isAdmin: false });
    } finally {
      globalThis.fetch = original;
    }
  });

  it('logout šalje Bearer token na /auth/logout', async () => {
    const original = globalThis.fetch;
    const f = fakeFetch({ status: 204 });
    globalThis.fetch = f.fn;
    try {
      await logout(URL_BASE, 'tok');
      expect(f.calls[0].url).toBe(`${URL_BASE}/auth/logout`);
      expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    } finally {
      globalThis.fetch = original;
    }
  });
});
