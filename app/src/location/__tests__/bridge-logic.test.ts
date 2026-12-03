// Pozicija na telefonu: dozvola, provjera koordinata i oblik odgovora. Telefon je simuliran.
import { answerGetLocation, type LocationReadMode, type PhonePosition } from '../bridge-logic';

function deps(mode: LocationReadMode, access: boolean, pos: PhonePosition | null) {
  let asked = 0;
  return {
    asked: () => asked,
    d: {
      readMode: async () => mode,
      hasAccess: async () => access,
      getPosition: async () => {
        asked += 1;
        return pos;
      },
    },
  };
}

const GOOD: PhonePosition = { lat: 44.1, lon: 17.7, accuracy: 9.4, timestamp: Date.parse('2026-12-02T10:00:00Z') };

test('čitanje isključeno: pozicija se ne čita', async () => {
  const { asked, d } = deps('never', true, GOOD);
  const res = await answerGetLocation(d);
  expect(res.ok).toBe(false);
  expect(asked()).toBe(0);
});

test('bez sistemske dozvole: greška, pozicija se ne čita', async () => {
  const { asked, d } = deps('always', false, GOOD);
  const res = await answerGetLocation(d);
  expect(res.ok).toBe(false);
  expect(asked()).toBe(0);
});

test('očitavanje ne uspije: greška sa porukom', async () => {
  const { d } = deps('always', true, null);
  const res = await answerGetLocation(d);
  expect(res.ok).toBe(false);
  expect(res.ok === false && res.error).toMatch(/nije dostupna/);
});

test('ispravna pozicija: vraća koordinate, tačnost i vrijeme; bez drugih polja', async () => {
  const { d } = deps('ask', true, GOOD);
  const res = await answerGetLocation(d);
  expect(res).toEqual({ ok: true, location: { lat: 44.1, lon: 17.7, accuracy: 9.4, at: '2026-12-02T10:00:00.000Z' } });
});

test('van opsega ili nepoznata tačnost: odbija se, odnosno tačnost ostaje null', async () => {
  expect((await answerGetLocation(deps('always', true, { ...GOOD, lat: 91 }).d)).ok).toBe(false);
  expect((await answerGetLocation(deps('always', true, { ...GOOD, lon: NaN }).d)).ok).toBe(false);
  const noAcc = await answerGetLocation(deps('always', true, { ...GOOD, accuracy: null }).d);
  expect(noAcc.ok === true && noAcc.location.accuracy).toBeNull();
});
