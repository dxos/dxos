//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Fact, type Pipeline } from '@dxos/echo-memory';

import { elapsed, usd } from './pipeline-diagram.ts';
import { namedEntities, selectPipeline } from './pipeline.ts';

const state = (props: Partial<Pipeline.State>): Pipeline.State => ({
  name: 'run',
  status: 'done',
  sources: [],
  stages: [],
  ...props,
});

const term = (entity: string, label: string, type?: Fact.EntityKind): Fact.Term => ({
  kind: 'entity',
  entity: Fact.EntityKey.make(entity),
  label,
  ...(type ? { type } : {}),
});

const fact = (id: string, subject: Fact.Term, object: Fact.Term): Fact.Fact => ({
  id: Fact.FactId.make(id),
  assertion: { subject, predicate: 'is', object },
  factuality: { value: 'CT+', polarity: '+' },
  attribution: { source: Fact.SourceUri.make('echo:/chat'), generatedAtTime: '2026-01-01T00:00:00.000Z' },
  recordedAt: '2026-01-01T00:00:00.000Z',
  extractor: { id: 'test', model: 'test', version: '1' },
  sourceHash: 'hash',
});

describe('pipeline', () => {
  test('a conversation shows its own state, and the space the run that is not of one', ({ expect }) => {
    const [chat, crawl] = [state({ id: 'echo:/chat', name: 'chat' }), state({ name: 'crawl' })];
    expect(selectPipeline([chat, crawl], 'echo:/chat')).toBe(chat);
    expect(selectPipeline([chat, crawl], 'echo:/other')).toBeUndefined();
    expect(selectPipeline([chat, crawl])).toBe(crawl);
    expect(selectPipeline([chat])).toBe(chat);
  });

  test('time worked is told apart from the time between the first run and the last', ({ expect }) => {
    const times = { startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-01-01T02:05:00.000Z' };
    expect(elapsed(state(times))).toBe('2 h 5 min');
    expect(elapsed(state({ ...times, activeMs: 8_000 }))).toBe('8 s');
    expect(elapsed(state({}))).toBeUndefined();
  });

  test('a cost under a cent is not shown as free', ({ expect }) => {
    expect([0, 0.004, 0.01, 12.4].map(usd)).toEqual(['$0.00', '<$0.01', '$0.01', '$12']);
  });

  test('lists each name once, with its kind and whether it is a contact', ({ expect }) => {
    const priya = term('echo://space/priya', 'Priya', 'person');
    const entities = namedEntities([
      fact('a', priya, term('g1-okapi', 'Okapi', 'org')),
      fact('b', priya, term('page', 'the billing page', 'thing')),
      fact('c', term('g2-okapi', 'Okapi', 'org'), term('g2-porto', 'Porto', 'place')),
      fact('d', term('g2-porto', 'Porto', 'place'), term('g3-porto', 'Porto', 'place')),
      fact('e', term('x', 'untyped'), { kind: 'literal', literal: 'text' }),
    ]);
    expect(entities.map(({ label, kind, linked, facts }) => [label, kind, linked, facts])).toEqual([
      ['Priya', 'person', true, 2],
      ['Okapi', 'org', false, 2],
      ['Porto', 'place', false, 2],
    ]);
  });
});
