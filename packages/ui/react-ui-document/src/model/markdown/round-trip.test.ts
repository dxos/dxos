// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Leaf, Mark } from 'wordgard/doc';
import { Alignment, Color, Paragraph, Underline } from 'wordgard/types';

import { documentSchema } from '../schema.ts';
import { docToSpans } from '../spans.ts';
import { fromMarkdown } from './parse.ts';
import { toMarkdown } from './serialize.ts';

/** Markdown in the form `toMarkdown` writes, so each parses and serializes back to the same bytes. */
const fixtures = [
  'Hello world\n',
  '## Title\n',
  '```ts\nconst x = 1;\nconst y = 2;\n```\n',
  '```\nplain\n```\n',
  '---\ntitle: x\n---\n\n# Notes\n',
  '```frontmatter\ntitle: x\n```\n',
  '> Quote\n',
  '> One\n>\n> Two\n',
  'a\n\n---\n\nb\n',
  '- one\n- two\n',
  '3. three\n4. four\n',
  '- One\n- Two\n  - Nested\n',
  '1. One\n   - Nested\n',
  '- [ ] buy milk\n- [x] done\n',
  '- \\[ ] buy milk\n',
  '|   a   |                  b |\n| :---: | -----------------: |\n| **x** | [y](https://y.org) |\n',
  '| a \\| b | c   |\n| ------ | --- |\n| 1      | 2   |\n',
  '**s** _e_ `c` ~~d~~\n',
  '**bold _both_** plain\n',
  '[site](https://x.org)\n',
  '[**bold** link](https://x.org)\n',
  '[Ada](echo:/abc) and [Bob](dxn:echo:@:01B)\n',
  '![A cat](https://x.org/cat.png)\n',
  '![Sheet](echo:/sheet)\n',
  'a\\\nb\n',
  'Not \\*bold\\* and \\[not a link]\n',
  '\\# not a heading\n',
  '1\\. not a list\n',
  '\\- not a list\n',
  'snake_case and \\_under\\_\n',
  '`` a`b ``\n',
  '<details>open</details>\n',
];

describe('toMarkdown', () => {
  test.for(fixtures)('round trip %j', (source, { expect }) => {
    const { markdown } = toMarkdown(fromMarkdown(source));
    expect(markdown).toBe(source);
  });

  test.for(fixtures)('runs map onto the stored text %j', (source, { expect }) => {
    const doc = fromMarkdown(source);
    // Every block and non-text leaf is one marker character in the Automerge string.
    const stored = docToSpans(doc)
      .map((span) => (span.type === 'text' ? span.value : '\uFFFC'))
      .join('');
    const { markdown, runs } = toMarkdown(doc);
    for (const run of runs) {
      if (run.storedLength === run.viewLength) {
        expect(markdown.slice(run.view, run.view + run.viewLength)).toBe(
          stored.slice(run.stored, run.stored + run.storedLength),
        );
      } else {
        expect(stored[run.stored]).toBe('\uFFFC');
      }
    }
    expect(runs.map((run) => run.view)).toEqual([...runs.map((run) => run.view)].sort((a, b) => a - b));
  });

  test('formatting markdown cannot hold is dropped', ({ expect }) => {
    const color = Color.of('red').addToSet(Underline.addToSet(Mark.none));
    const paragraph = Paragraph.withMarks(Alignment.of('center').addToSet(Mark.none)).create([
      Leaf.text('Red', color),
      Leaf.text(' text'),
    ]);
    expect(toMarkdown(documentSchema().doc([paragraph])).markdown).toBe('Red text\n');
  });

  test('an empty document is empty', ({ expect }) => {
    expect(toMarkdown(fromMarkdown('')).markdown).toBe('');
  });
});
