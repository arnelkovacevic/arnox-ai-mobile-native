/** @jest-environment node */
import { parseMarkdown, splitInline } from '@/chat/markdown';

describe('parseMarkdown', () => {
  it('paragrafi odvojeni praznim redom', () => {
    expect(parseMarkdown('prvi\n\ndrugi')).toEqual([
      { kind: 'paragraph', text: 'prvi' },
      { kind: 'paragraph', text: 'drugi' },
    ]);
  });

  it('liste: neuredne i uredne, odvojene promjenom tipa', () => {
    expect(parseMarkdown('- a\n- b\n1. c')).toEqual([
      { kind: 'list', ordered: false, items: ['a', 'b'] },
      { kind: 'list', ordered: true, items: ['c'] },
    ]);
  });

  it('blok koda sa jezikom; sadržaj se ne parsira kao markdown', () => {
    expect(parseMarkdown('```ts\n- nije lista\n```')).toEqual([
      { kind: 'code', lang: 'ts', code: '- nije lista' },
    ]);
  });

  it('nepotpun blok koda (dok stiže odgovor) ide do kraja teksta', () => {
    expect(parseMarkdown('```js\nconst a = 1')).toEqual([
      { kind: 'code', lang: 'js', code: 'const a = 1' },
    ]);
  });

  it('tekst prije i poslije koda', () => {
    expect(parseMarkdown('uvod\n```\nx\n```\nkraj')).toEqual([
      { kind: 'paragraph', text: 'uvod' },
      { kind: 'code', lang: '', code: 'x' },
      { kind: 'paragraph', text: 'kraj' },
    ]);
  });
});

describe('parseMarkdown: naslovi, citati i tabele', () => {
  it('naslov nivoa 1 do 3', () => {
    expect(parseMarkdown('# A\n## B\n### C')).toEqual([
      { kind: 'heading', level: 1, text: 'A' },
      { kind: 'heading', level: 2, text: 'B' },
      { kind: 'heading', level: 3, text: 'C' },
    ]);
  });

  it('uzastopni citati su jedna značka', () => {
    expect(parseMarkdown('> Moj izbor\n> za programiranje')).toEqual([
      { kind: 'quote', text: 'Moj izbor za programiranje' },
    ]);
  });

  it('tabela sa poravnanjem kolona', () => {
    const src = '| Model | Veličina | RAM |\n|:---|---:|:---:|\n| Qwen 3.5 9B | 9B | 7–9 GB |\n| Gemma | 12B | 8–10 GB |';
    expect(parseMarkdown(src)).toEqual([
      {
        kind: 'table',
        align: ['left', 'right', 'center'],
        header: ['Model', 'Veličina', 'RAM'],
        rows: [
          ['Qwen 3.5 9B', '9B', '7–9 GB'],
          ['Gemma', '12B', '8–10 GB'],
        ],
      },
    ]);
  });

  it('tabela bez vodećih i završnih cijevi; kratak red se dopunjava praznim ćelijama', () => {
    expect(parseMarkdown('a | b\n--- | ---\nx |')).toEqual([
      { kind: 'table', align: [null, null], header: ['a', 'b'], rows: [['x', '']] },
    ]);
  });

  it('tabela sa jednom kolonom; bez dvotačke poravnanje nije navedeno (null)', () => {
    expect(parseMarkdown('| a |\n|---|\n| 1 |')).toEqual([
      { kind: 'table', align: [null], header: ['a'], rows: [['1']] },
    ]);
  });

  it('eksplicitno lijevo poravnanje (:---) ostaje lijevo', () => {
    expect(parseMarkdown('| a |\n|:---|\n| 1 |')).toEqual([
      { kind: 'table', align: ['left'], header: ['a'], rows: [['1']] },
    ]);
  });

  it('nepotpuna tabela (još nema reda sa crticama) ostaje paragraf', () => {
    expect(parseMarkdown('| a | b |')).toEqual([{ kind: 'paragraph', text: '| a | b |' }]);
  });

  it('tekst poslije tabele (prazan red) nije dio tabele', () => {
    const blocks = parseMarkdown('| a |\n|---|\n| 1 |\n\nkraj');
    expect(blocks.map((b) => b.kind)).toEqual(['table', 'paragraph']);
  });

  it('tabela unutar bloka koda ostaje kod', () => {
    expect(parseMarkdown('```\n| a |\n|---|\n```')).toEqual([
      { kind: 'code', lang: '', code: '| a |\n|---|' },
    ]);
  });
});

describe('splitInline', () => {
  it('izdvaja inline kod', () => {
    expect(splitInline('pozovi `fetch()` pa `x`')).toEqual([
      { code: false, text: 'pozovi ' },
      { code: true, text: 'fetch()' },
      { code: false, text: ' pa ' },
      { code: true, text: 'x' },
    ]);
  });
});
