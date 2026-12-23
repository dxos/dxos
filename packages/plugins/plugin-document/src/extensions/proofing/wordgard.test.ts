//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';
import { Leaf, type Plot } from 'wordgard/doc';

import * as EffectEx from '@dxos/effect/EffectEx';
import { fromMarkdown, toMarkdown } from '@dxos/react-ui-document/model';

import { ProofingController } from '../../proofing/index.ts';
import { spellingRule } from '../../proofing/spelling.ts';
import { toEditorRanges } from './wordgard.ts';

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
