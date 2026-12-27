//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Fact } from '@dxos/echo-memory';

import { groupFacts } from './types.ts';

const fact = (id: string, subject: string, object: string, source: string, generatedAtTime: string): Fact.Fact =>
  Fact.make({
    id,
    assertion: {
      subject: { kind: 'entity', entity: subject },
      predicate: 'owns',
      object: { kind: 'literal', literal: object },
    },
    factuality: { value: 'CT+', polarity: '+' },
    attribution: { agent: 'mailto:alice@example.com', source, generatedAtTime },
    recordedAt: '2026-10-13T07:30:05Z',
    extractor: { id: 'default', model: 'model', version: '1' },
    sourceHash: 'abc',
  });

const FACTS = [
  fact('1', 'priya', 'billing', 'dxn:q:m1', '2026-10-13T07:30:00Z'),
  fact('2', 'okapi', 'storage', 'dxn:q:m1', '2026-10-13T07:30:00Z'),
  fact('3', 'priya', 'search', 'dxn:q:m2', '2026-10-14T07:30:00Z'),
];

describe('groupFacts', () => {
  test('groups by the entity the facts are about', ({ expect }) => {
    const groups = groupFacts(FACTS, '');
    expect(groups.map(({ key, facts }) => [key, facts.map(({ id }) => id)])).toEqual([
      ['priya', ['1', '3']],
      ['okapi', ['2']],
    ]);
    expect([...groups[0].conflictedIds]).toEqual(['1', '3']);
    expect(groups[1].conflicted).toBe(false);
  });

  test('groups by source, newest first, and marks facts that disagree across sources', ({ expect }) => {
    const groups = groupFacts(FACTS, '', { by: 'source', sourceLabel: (source) => `Message ${source}` });
    expect(groups.map(({ subject, facts }) => [subject, facts.map(({ id }) => id)])).toEqual([
      ['Message dxn:q:m2', ['3']],
      ['Message dxn:q:m1', ['1', '2']],
    ]);
    expect(groups.map(({ conflictedIds }) => [...conflictedIds])).toEqual([['3'], ['1']]);
  });
});
