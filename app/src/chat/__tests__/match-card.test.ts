// Kartica rezultata: ispravan JSON postaje kartica, neispravan ostaje kod; pobjednik i neriješeno.
import { parseMatch, winnerOf } from '../match-card';

const GOOD = JSON.stringify({
  home: 'Cagliari',
  away: 'Milan',
  home_score: 0,
  away_score: 1,
  date: '30.11.2026',
  competition: 'Serie A',
  round: '13. kolo',
  scorers: ["Adrien Rabiot 8'"],
});

test('ispravan blok se parsira u podatke utakmice', () => {
  const m = parseMatch(GOOD);
  expect(m).toEqual({
    home: 'Cagliari',
    away: 'Milan',
    homeScore: 0,
    awayScore: 1,
    date: '30.11.2026',
    competition: 'Serie A',
    round: '13. kolo',
    scorers: ["Adrien Rabiot 8'"],
  });
  expect(winnerOf(m!)).toBe('Milan');
});

test('neispravan ili nepotpun blok ne postaje kartica', () => {
  expect(parseMatch('nije json')).toBeNull();
  expect(parseMatch(JSON.stringify({ home: 'A' }))).toBeNull();
  expect(parseMatch(JSON.stringify({ home: 'A', away: 'B', home_score: 'dva', away_score: 1 }))).toBeNull();
  expect(parseMatch('[1,2]')).toBeNull();
});

test('neriješeno nema pobjednika; opcijska polja mogu nedostajati', () => {
  const m = parseMatch(JSON.stringify({ home: 'Inter', away: 'Roma', home_score: 2, away_score: 2 }));
  expect(m).not.toBeNull();
  expect(winnerOf(m!)).toBeNull();
  expect(m!.scorers).toEqual([]);
  expect(m!.date).toBeNull();
});

test('JSON bez oznake jezika u formatu rezultata se parsira kao kartica', () => {
  const m = parseMatch(JSON.stringify({ home: 'Milan', away: 'Cagliari', home_score: 1, away_score: 0, date: '2026-12-09', competition: 'Serie A', round: '13. kolo', scorers: ["Rabiot 75'"] }));
  expect(m?.home).toBe('Milan');
  expect(winnerOf(m!)).toBe('Milan');
});

test('JSON kao običan pasus (više redova) se parsira kao kartica', () => {
  const text = '{\n"home":"Milan",\n"away":"Cagliari",\n"home_score":1,\n"away_score":0\n}';
  expect(parseMatch(text)?.away).toBe('Cagliari');
});
