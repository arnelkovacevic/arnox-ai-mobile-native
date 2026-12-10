// Podebljani i kurzivni tekst u chat porukama (bez zvjezdica u prikazu).
import { splitInlineStyled } from '../markdown';

test('**podebljano** i __podebljano__ se prikazuju bez zvjezdica', () => {
  expect(splitInlineStyled('Milan je **pobijedio** ovdje')).toEqual([
    { code: false, bold: false, italic: false, text: 'Milan je ' },
    { code: false, bold: true, italic: false, text: 'pobijedio' },
    { code: false, bold: false, italic: false, text: ' ovdje' },
  ]);
  expect(splitInlineStyled('__ok__').map((s) => s.text)).toEqual(['ok']);
});

test('*kurziv* i kod ostaju odvojeni', () => {
  expect(splitInlineStyled('*kosi* i `kod`')).toEqual([
    { code: false, bold: false, italic: true, text: 'kosi' },
    { code: false, bold: false, italic: false, text: ' i ' },
    { code: true, bold: false, italic: false, text: 'kod' },
  ]);
});

test('običan tekst bez oznaka ostaje jedan dio', () => {
  expect(splitInlineStyled('bez oznaka')).toEqual([{ code: false, bold: false, italic: false, text: 'bez oznaka' }]);
});
