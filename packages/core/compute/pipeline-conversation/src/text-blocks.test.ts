//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { documentBlocks, findQuote, outlineBlocks } from './text-blocks.ts';

describe('documentBlocks', () => {
  test('a heading is what a paragraph is under, not a paragraph', ({ expect }) => {
    expect(documentBlocks('# Plan\n\nIntro.\n\n## Risks\nFirst.\nSame one.\n\n# Next\n\nLast.')).toEqual([
      { key: 'Intro.', text: 'Intro.', path: ['Plan'] },
      { key: 'First.\nSame one.', text: 'First.\nSame one.', path: ['Plan', 'Risks'] },
      { key: 'Last.', text: 'Last.', path: ['Next'] },
    ]);
  });

  test('moving a paragraph, renaming its heading or ticking a box keeps its key; equal ones are one', ({ expect }) => {
    const keys = (text: string) => documentBlocks(text).map(({ key }) => key);
    expect(keys('# A\n\nOne.\n\nTwo.')).toEqual(keys('# B\n\nOne.\n\nTwo.'));
    expect(keys('One.\n\nTwo.').sort()).toEqual(keys('Two.\n\nOne.').sort());
    expect(keys('- [ ] Ship it')).toEqual(keys('- [x] Ship it'));
    expect(keys('* One\n+ Two\n1) Three')).toEqual(keys('- One\n- Two\n1. Three'));
    expect(keys('One.\n\nOne.')).toEqual(['One.']);
  });

  test('code, front matter, comments and addresses are left out, and a link keeps its label', ({ expect }) => {
    const text = [
      '---\ntitle: x\n---',
      'See [Priya](echo:/abc) at https://example.com/a now.',
      '```ts\nconst secret = 1;\n\nmore\n```',
      '<!-- note -->',
      '![chart](a.png)',
      '***',
      'After.',
    ].join('\n\n');
    expect(documentBlocks(text).map(({ text }) => text)).toEqual(['See Priya at  now.', 'After.']);
  });

  test('emphasis is not part of what a paragraph says, so formatting a word keeps its key', ({ expect }) => {
    const [{ text }] = documentBlocks('It needs **40 TB** of *fast* __cheap__ _new_ ~~old~~ `ssd` ***storage***.');
    expect(text).toBe('It needs 40 TB of fast cheap new old ssd storage.');
    const plain = '- one\n- two * 3 * 4 is a_b_c and 2*3*4';
    expect(documentBlocks(plain)[0].text).toBe(plain);
  });

  test('a fence still being written leaves out its lines and nothing after them', ({ expect }) => {
    const texts = (text: string) => documentBlocks(text).map(({ text }) => text);
    expect(texts('Before.\n\n```ts\nconst one = 1;\n\nAfter.\n\nLast.')).toEqual(['Before.', 'After.', 'Last.']);
    expect(texts('Before.\n\n```ts\nconst one = 1;')).toEqual(['Before.']);
    expect(texts('Before.\n\n```ts\none\n\ntwo\n```\n\nAfter.')).toEqual(['Before.', 'After.']);
    expect(texts('1. Run it:\n\n    ```sh\n    npm test\n    ```\n\nAfter.')).toEqual(['1. Run it:', 'After.']);
  });

  test('a comparison is not a tag, and a tag parts the words around it', ({ expect }) => {
    const [{ text }] = documentBlocks('Revenue <$5M in 2024 and >$10M in 2025; x < y > z.');
    expect(text).toBe('Revenue <$5M in 2024 and >$10M in 2025; x < y > z.');
    expect(documentBlocks('Lisbon<br>Porto <https://example.com/a>')[0].text).toBe('Lisbon Porto');
  });

  test('a link starts at the last bracket before its label', ({ expect }) => {
    expect(documentBlocks('[a [plan](https://okapi.test) is ready.')[0].text).toBe('[a plan is ready.');
  });

  test('a rule at the top is not front matter', ({ expect }) => {
    expect(documentBlocks('---\n\nOne.\n\n---\n\nTwo.').map(({ text }) => text)).toEqual(['One.', 'Two.']);
  });

  test('a heading with a long run of spaces is read at once', ({ expect }) => {
    const start = performance.now();
    documentBlocks(`# a${' '.repeat(5_000)}b\n\nOne.`);
    expect(performance.now() - start).toBeLessThan(500);
    expect(documentBlocks('# Plan ##\n\nOne.')[0].path).toEqual(['Plan']);
  });
});

describe('outlineBlocks', () => {
  test('an item is under its parents, which are part of its key', ({ expect }) => {
    const blocks = outlineBlocks('- [ ] Okapi\n  - [x] owner: Ben\n    more\n- [ ] Northpine\n  - [ ] owner: Ben');
    expect(blocks.map(({ text, path }) => [text, path])).toEqual([
      ['Okapi', []],
      ['owner: Ben\nmore', ['Okapi']],
      ['Northpine', []],
      ['owner: Ben', ['Northpine']],
    ]);
    expect(new Set(blocks.map(({ key }) => key)).size).toBe(4);
  });

  test('ticking an item keeps its key', ({ expect }) => {
    expect(outlineBlocks('- [ ] One')).toEqual(outlineBlocks('- [x] One'));
  });
});

describe('findQuote', () => {
  /** What is found of a quote in the block that starts with `start`. */
  const found = (markdown: string, start: string, quote?: string, outline = false) => {
    const block = (outline ? outlineBlocks : documentBlocks)(markdown).findLast(({ text }) => text.startsWith(start));
    const range = findQuote(markdown, { outline, key: block?.key ?? '', quote });
    return range && markdown.slice(range.from, range.to);
  };

  test('finds a quote through formatting, line breaks and links', ({ expect }) => {
    expect(found('So **Priya** owns\nthe [mailer](echo:/a/b).', 'So', 'priya owns the mailer')).toBe(
      'Priya** owns\nthe [mailer',
    );
    expect(found('[Priya](echo:/a/b) owns it.', 'Priya', 'Priya owns it.')).toBe('Priya](echo:/a/b) owns it');
    expect(found('North**pine** is in Oslo.', 'North', 'Northpine is in Oslo')).toBe('North**pine** is in Oslo');
  });

  test('finds whole words only', ({ expect }) => {
    expect(findQuote('Supriya owns it. Priya owns it.', { outline: false, key: 'x', quote: 'Priya' })).toBeUndefined();
    const text = 'Supriya owns it. Priya owns it.';
    expect(findQuote(text, { outline: false, key: text, quote: 'Priya owns it' })).toEqual({ from: 17, to: 30 });
  });

  test('looks in the block it was read from, not in code or another item that says the same', ({ expect }) => {
    const document = '---\ntitle: x\n---\n<!-- a\n\nb -->\n```\nPriya owns it.\n```\r\n\r\nNote: Priya owns it.';
    const [{ key }] = documentBlocks(document);
    expect(findQuote(document, { outline: false, key, quote: 'Priya owns it' })?.from).toBe(
      document.lastIndexOf('Priya'),
    );
    const outline = '- Okapi\n  - owner: Ben\n- Northpine\n  - owner: Ben';
    const last = outlineBlocks(outline).at(-1);
    expect(findQuote(outline, { outline: true, key: last?.key ?? '', quote: 'owner: Ben' })?.from).toBe(
      outline.lastIndexOf('owner'),
    );
  });

  test('finds the whole block where it does not hold the quote', ({ expect }) => {
    expect(found('One.\n\nPriya owns it.', 'Priya', 'Omar owns it')).toBe('Priya owns it');
    expect(found('One.\n\nPriya owns it.', 'Priya')).toBe('Priya owns it');
  });

  // Searching the rest of the text for each would take seconds.
  test.for(['[Priya](', '![', '![Priya](', '[', '**Priya ', '~~Priya ', '`Priya ', '*Priya ', '_Priya ', '__Priya '])(
    'formatting that is not finished is searched at once: %s',
    (unfinished, { expect }) => {
      const text = `${unfinished.repeat(32_000)}\n\nPriya owns it.`;
      const start = performance.now();
      expect(found(text, 'Priya owns', 'Priya owns it')).toBe('Priya owns it');
      expect(performance.now() - start).toBeLessThan(1_000);
    },
  );

  test.for(['```ts\n\n', '```ts\n', '<!-- ', 'okapi.'])(
    'a fence, comment or name that is not finished is read at once: %j',
    (unfinished, { expect }) => {
      const start = performance.now();
      documentBlocks(unfinished.repeat(32_000));
      expect(performance.now() - start).toBeLessThan(1_000);
    },
  );
});
