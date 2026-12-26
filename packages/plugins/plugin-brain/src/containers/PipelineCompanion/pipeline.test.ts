//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Pipeline } from '@dxos/echo-memory';

import { elapsed, usd } from './pipeline-diagram.ts';
import { selectPipeline } from './pipeline.ts';

const state = (props: Partial<Pipeline.State>): Pipeline.State => ({
  name: 'run',
  status: 'done',
  sources: [],
  stages: [],
  ...props,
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
});
