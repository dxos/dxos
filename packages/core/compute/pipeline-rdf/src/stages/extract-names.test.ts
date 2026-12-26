//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { expect } from 'vitest';

import { Fact } from '@dxos/echo-memory';

import { queuedAiService } from '../testing/index.ts';
import { type ExtractDocument } from '../types/index.ts';
import { extractTranscriptFacts } from './extract-facts.ts';

const DOCS: ExtractDocument[] = [
  { text: 'Priya met Okapi in Porto.', source: 'doc#1', conversation: 'doc', author: 'Alice', date: '2026-06-01' },
  { text: 'Okapi was late.', source: 'doc#2', conversation: 'doc', author: 'Alice', date: '2026-06-01' },
];

const NAMES = [
  { label: 'Priya', kind: 'person' },
  { label: 'Okapi', kind: 'org' },
  { label: 'okapi', kind: 'org' },
  { label: 'Northpine', kind: 'org' },
  { label: 'late', kind: 'thing' },
];

describe('extraction of names', () => {
  it.effect(
    'each name is a mention in the documents whose text holds it, and one no text holds is dropped',
    Effect.fnUntraced(function* () {
      const results = yield* extractTranscriptFacts(DOCS, { names: true }).pipe(
        Effect.provide(queuedAiService([{ facts: [], names: NAMES }], [])),
      );
      expect(results.flatMap(({ facts }) => facts).every(Fact.isMention)).toBe(true);
      const labels = results.map(({ facts }) =>
        facts.map(({ assertion: { object } }) => (object.kind === 'entity' ? object.label : undefined)),
      );
      expect(labels).toEqual([['Priya', 'Okapi'], ['Okapi']]);
    }),
  );

  it.effect(
    'a name is a whole word, except where words are not set apart',
    Effect.fnUntraced(function* () {
      const [doc] = DOCS;
      const docs = ['Ann joined.', 'Joanna joined.', "Ann's team met.", '田中さんが来た。'].map((text, index) => ({
        ...doc,
        text,
        source: `doc#${index}`,
      }));
      const names = ['Ann', '田中'].map((label) => ({ label, kind: 'person' }));
      const results = yield* extractTranscriptFacts(docs, { names: true }).pipe(
        Effect.provide(queuedAiService([{ facts: [], names }], [])),
      );
      expect(results.map(({ facts }) => facts.length)).toEqual([1, 0, 1, 1]);
    }),
  );

  it.effect(
    'the request does not ask for names unless told to, and ignores any it is given',
    Effect.fnUntraced(function* () {
      const prompts: unknown[] = [];
      const results = yield* extractTranscriptFacts(DOCS).pipe(
        Effect.provide(queuedAiService([{ facts: [], names: NAMES }], prompts)),
      );
      expect(JSON.stringify(prompts)).not.toContain('names');
      expect(results.flatMap(({ facts }) => facts)).toEqual([]);
    }),
  );
});
