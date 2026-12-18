import { chunkText, detectSpeechLang, pickVoice, toSpeakable } from '../speakable';

test('čita se tekst bez oznaka, koda i adresa', () => {
  const md = '# Naslov\n\n**Važno**: vidi [vodič](https://example.com) [1]\n```js\nx()\n```\n- prva\n| A | B |\n|---|---|\n| 1 | 2 |';
  expect(toSpeakable(md)).toBe('Naslov. Važno: vidi vodič. prva. A, B. 1, 2.');
});

test('jezik odgovora se prepoznaje, a kratak tekst uzima jezik aplikacije', () => {
  expect(detectSpeechLang('Ovo je odgovor koji se može pročitati.', 'en')).toBe('bs');
  expect(detectSpeechLang('Questo è il testo che non sono riuscito a leggere.', 'bs')).toBe('it');
  expect(detectSpeechLang('This is the answer to what you asked.', 'bs')).toBe('en');
  expect(detectSpeechLang('Das ist die Antwort und nicht mehr.', 'bs')).toBe('de');
  expect(detectSpeechLang('OK', 'it')).toBe('it');
});

test('dugi tekst se dijeli po rečenicama bez gubitka', () => {
  const text = 'Jedna rečenica. '.repeat(20).trim();
  const parts = chunkText(text, 50);
  expect(parts.every((p) => p.length <= 50 && p.endsWith('.'))).toBe(true);
  expect(parts.join(' ')).toBe(text);
});

test('glas: bosanski pa hrvatski, bez mrežnih glasova', () => {
  const v = (identifier: string, language: string, quality = 'Default') => ({ identifier, language, quality });
  expect(pickVoice([v('hr-local', 'hr-HR'), v('bs-network', 'bs-BA')], 'bs')?.identifier).toBe('hr-local');
  expect(pickVoice([v('hr-local', 'hr-HR'), v('bs-local', 'bs-BA')], 'bs')?.identifier).toBe('bs-local');
  expect(pickVoice([v('it-ch', 'it-CH'), v('it-it', 'it-IT')], 'it')?.identifier).toBe('it-it');
  expect(pickVoice([v('en-us', 'en-US')], 'de')).toBeNull();
});
