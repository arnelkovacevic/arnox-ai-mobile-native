// Lista utakmica: niz JSON objekata postaje lista, neispravne stavke se preskaču, skraćenice timova.
import { parseMatchList, teamInitials } from '../match-card';

test('niz utakmica se parsira; status je opcionalan', () => {
  const items = parseMatchList(
    JSON.stringify([
      { home: 'Arsenal FC', away: 'Real Madrid', home_score: 2, away_score: 4, status: 'Kraj' },
      { home: 'Lens', away: 'Bodø/Glimt', home_score: 4, away_score: 0 },
    ])
  );
  expect(items).not.toBeNull();
  expect(items).toHaveLength(2);
  expect(items![0].status).toBe('Kraj');
  expect(items![0].match.homeScore).toBe(2);
  expect(items![1].status).toBeNull();
});

test('neispravne stavke se preskaču; sve neispravne daju null', () => {
  const items = parseMatchList(JSON.stringify([{ home: 'A' }, { home: 'Inter', away: 'Roma', home_score: 1, away_score: 0 }]));
  expect(items).toHaveLength(1);
  expect(items![0].match.home).toBe('Inter');
  expect(parseMatchList(JSON.stringify([{ home: 'A' }]))).toBeNull();
});

test('objekat umjesto niza i neispravan JSON nisu lista', () => {
  expect(parseMatchList(JSON.stringify({ home: 'A', away: 'B', home_score: 1, away_score: 0 }))).toBeNull();
  expect(parseMatchList('nije json')).toBeNull();
  expect(parseMatchList('[]')).toBeNull();
});

test('skraćenica tima preskače prefikse kluba', () => {
  expect(teamInitials('SK Slovan Bratislava')).toBe('SLO');
  expect(teamInitials('FC Shakhtar Donetsk')).toBe('SHA');
  expect(teamInitials('Arsenal FC')).toBe('ARS');
  expect(teamInitials('Real Madrid')).toBe('REA');
  expect(teamInitials('')).toBe('');
});
