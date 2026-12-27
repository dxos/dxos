//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';
import { Leaf, type Plot } from 'wordgard/doc';
import { GardState } from 'wordgard/state';

import * as EffectEx from '@dxos/effect/EffectEx';
import { createBasicExtensions } from '@dxos/react-ui-document';
import { fromMarkdown, toMarkdown } from '@dxos/react-ui-document/model';

import { ProofingController } from '../../proofing/index.ts';
import { spellingRule } from '../../proofing/spelling.ts';
import { inParagraph } from './types.ts';
import { targetAt, toEditorRanges } from './wordgard.ts';

const textBetween = (doc: Plot.Doc, from: number, to: number): string =>
  doc
    .slice(from, to)
    .map((token) => (token instanceof Leaf && token.isText ? String(token.tag.param) : ''))
    .join('');

/** Flags the words it is given, standing in for a dictionary. */
const unknownWords = (...words: string[]) =>
  spellingRule({
    check: (list) => Effect.succeed(list.map((word) => !words.includes(word))),
    suggest: () => Effect.succeed([]),
  });

describe('toEditorRanges', () => {
  test('maps markdown-view findings to the editor range of the word', async ({ expect }) => {
    const doc = fromMarkdown('# A titel\n\nWe **recieve** it, in *teh* end.');
    const view = toMarkdown(doc);
    const findings = await EffectEx.runPromise(
      new ProofingController([unknownWords('titel', 'recieve', 'teh')]).check(view.markdown),
    );
    const ranges = toEditorRanges(doc, view, findings);
    expect(ranges.map(({ from, to }) => textBetween(doc, from, to))).toEqual(['titel', 'recieve', 'teh']);
  });
});

describe('targetAt', () => {
  const doc = fromMarkdown('We **recieve** it.');
  const create = (selection?: { anchor: number; head: number }) =>
    GardState.create({ doc, selection, config: createBasicExtensions() });

  test('finds the word under a position, across inline marks', ({ expect }) => {
    const state = create();
    const words = new Set<string>();
    for (let pos = 0; pos <= doc.length; pos++) {
      const target = targetAt(state, pos);
      expect(target.selection).toBe(false);
      if (target.text) {
        words.add(target.text);
      } else {
        expect([target.from, target.to]).toEqual([pos, pos]);
      }
    }
    expect([...words]).toEqual(expect.arrayContaining(['We', 'recieve', 'it']));
  });

  test('a position inside the selection targets the whole selection', ({ expect }) => {
    const from = create().wordAt(2)?.from ?? 0;
    const to = doc.length - 1;
    const state = create({ anchor: from, head: to });
    const target = targetAt(state, from + 1);
    expect(target?.selection).toBe(true);
    expect(target?.text).toBe(state.doc.textContent({ from, to }));
  });

  test('a paragraph offset is the editor position of the same text', ({ expect }) => {
    const paragraphs = fromMarkdown('# Title\n\nWe **recieve** it.');
    const state = GardState.create({ doc: paragraphs, config: createBasicExtensions() });
    const word = state.wordAt(paragraphs.length - 3);
    const target = targetAt(state, word?.from ?? 0);
    expect(target.paragraph.text).toBe('We recieve it.');
    const offset = target.paragraph.text.indexOf(target.text);
    expect(target.paragraph.from + offset).toBe(target.from);
    const range = inParagraph(target, { from: 0, to: 2 });
    expect(state.doc.textContent(range)).toBe('We');
  });
});
