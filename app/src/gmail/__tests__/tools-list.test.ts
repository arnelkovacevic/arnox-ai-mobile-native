// Lista Gmail alata u aplikaciji mora biti ista kao na serveru (24 alata, svaki sa prikazanim nazivom).
import { GMAIL_TOOL_NAMES, GMAIL_TOOL_TITLES } from '../tools-list';

test('25 alata, svaki ima naziv', () => {
  expect(GMAIL_TOOL_NAMES).toHaveLength(25);
  for (const name of GMAIL_TOOL_NAMES) expect(GMAIL_TOOL_TITLES[name]).toBeTruthy();
});

test('nema duplih identifikatora', () => {
  expect(new Set(GMAIL_TOOL_NAMES).size).toBe(GMAIL_TOOL_NAMES.length);
});
