// Lista Gmail alata u aplikaciji mora biti ista kao na serveru (25 alata), a svaki ima prijevod naziva u sva četiri jezika.
import { GMAIL_TOOL_NAMES, gmailToolTitleKey } from '../tools-list';
import bs from '@/i18n/locales/bs.json';
import it from '@/i18n/locales/it.json';
import en from '@/i18n/locales/en.json';
import de from '@/i18n/locales/de.json';

test('25 alata, nema duplih identifikatora', () => {
  expect(GMAIL_TOOL_NAMES).toHaveLength(25);
  expect(new Set(GMAIL_TOOL_NAMES).size).toBe(GMAIL_TOOL_NAMES.length);
});

test('svaki alat ima naziv u sva četiri jezika', () => {
  for (const name of GMAIL_TOOL_NAMES) {
    const key = gmailToolTitleKey(name) as string;
    for (const dict of [bs, it, en, de] as unknown as Record<string, string>[]) {
      expect(dict[key]).toBeTruthy();
    }
  }
});
