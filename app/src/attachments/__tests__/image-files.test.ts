// Ime lokalne kopije je ID priloga na serveru: različite slike imaju različite putanje.
import { localImagePath } from '../image-files';

test('putanja zavisi od ID-ja priloga, ne od imena', () => {
  expect(localImagePath(12)).toMatch(/attachments\/12\.jpg$/);
  expect(localImagePath(12)).not.toBe(localImagePath(13));
});
