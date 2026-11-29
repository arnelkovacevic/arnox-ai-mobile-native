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
