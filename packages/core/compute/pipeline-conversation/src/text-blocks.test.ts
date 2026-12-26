//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { documentBlocks, outlineBlocks } from './text-blocks.ts';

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
    const plain = '* one\n* two * 3 * 4 is a_b_c and 2*3*4';
    expect(documentBlocks(plain)[0].text).toBe(plain);
  });

  test('an unclosed fence leaves out the rest', ({ expect }) => {
    expect(documentBlocks('Before.\n\n```\nAfter.').map(({ text }) => text)).toEqual(['Before.']);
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
