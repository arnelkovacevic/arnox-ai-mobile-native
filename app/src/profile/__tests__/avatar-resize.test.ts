// Smanjivanje slike profila: dimenzije, ulazna granica 15 MB, kvalitet po koracima, mala slika bez promjene.
import { AVATAR_TARGET_BYTES, prepareAvatar, resizeFor, type ResizeDeps } from '@/profile/avatar-resize';

// Lažni native modul: veličina izlaza zavisi od kvaliteta (kvalitet 0,8 → 600 KB, 0,6 → 300 KB, 0,4 → 150 KB).
function fakeDeps(sizeByQuality: Record<string, number> = { '0.8': 600 * 1024, '0.6': 300 * 1024, '0.4': 150 * 1024 }) {
  const calls: { resize: unknown; compress: number }[] = [];
  let current = 0;
  const deps: ResizeDeps = {
    async manipulate(uri, resize, compress) {
      calls.push({ resize, compress });
      current = sizeByQuality[String(compress)] ?? 0;
      return { uri: `${uri}#${compress}` };
    },
    async fileSize(uri) {
      return uri.includes('#') ? current : 1024;
    },
  };
  return { deps, calls };
}

const BIG = { uri: 'file:///galerija/velika.jpg', width: 4032, height: 3024, fileSize: 5 * 1024 * 1024, mimeType: 'image/jpeg' };

describe('resizeFor', () => {
  it('najduža strana 512, odnos stranica se zadržava', () => {
    expect(resizeFor(4032, 3024)).toEqual({ width: 512 });
    expect(resizeFor(3024, 4032)).toEqual({ height: 512 });
    expect(resizeFor(400, 300)).toBeNull();
  });
});

describe('prepareAvatar', () => {
  it('slika 5 MB se smanjuje ispod 256 KB (kvalitet 0,8 je prevelik, 0,6 je i dalje prevelik, 0,4 prolazi)', async () => {
    const { deps, calls } = fakeDeps({ '0.8': 600 * 1024, '0.6': 300 * 1024, '0.4': 150 * 1024 });
    const r = await prepareAvatar(BIG, deps);
    expect(r.ok).toBe(true);
    expect(calls.map((c) => c.compress)).toEqual([0.8, 0.6, 0.4]);
    expect(calls[0].resize).toEqual({ width: 512 });
    if (r.ok) expect(r.mime).toBe('image/jpeg');
  });

  it('ako ni 0,4 nije dovoljno, vraća poruku da se ne može smanjiti', async () => {
    const { deps } = fakeDeps({ '0.8': 900 * 1024, '0.6': 500 * 1024, '0.4': 300 * 1024 });
    expect(await prepareAvatar(BIG, deps)).toEqual({ ok: false, reason: 'cannot_shrink' });
  });

  it('ulaz preko 15 MB se odbija prije smanjivanja', async () => {
    const { deps, calls } = fakeDeps();
    const r = await prepareAvatar({ ...BIG, fileSize: 15 * 1024 * 1024 + 1 }, deps);
    expect(r).toEqual({ ok: false, reason: 'too_large_input' });
    expect(calls).toHaveLength(0);
  });

  it('slika koja je već mala i lagana prolazi bez promjene dimenzija', async () => {
    const { deps, calls } = fakeDeps();
    const small = { uri: 'file:///mala.png', width: 300, height: 200, fileSize: 40 * 1024, mimeType: 'image/png' };
    const r = await prepareAvatar(small, deps);
    expect(r).toEqual({ ok: true, uri: 'file:///mala.png', mime: 'image/png' });
    expect(calls).toHaveLength(0);
  });

  it('cilj je 256 KB', () => {
    expect(AVATAR_TARGET_BYTES).toBe(256 * 1024);
  });
});
