//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { ContentBlock } from '@dxos/types';

import { openEntries, toEntries } from './ToolWidget.tsx';

const call = (toolCallId: string): ContentBlock.ToolCall => ({
  _tag: 'toolCall',
  toolCallId,
  name: 'eval',
  input: '{}',
  providerExecuted: false,
});

const result = (toolCallId: string, displayName: string): ContentBlock.ToolResult => ({
  _tag: 'toolResult',
  toolCallId,
  name: 'eval',
  result: '"ok"',
  displayName,
  providerExecuted: false,
});

describe('toEntries', () => {
  test('a result names the call with its id when one response made several calls', ({ expect }) => {
    const entries = toEntries([call('a'), call('b'), result('a', 'Scraper'), result('b', 'Forecast')]);
    expect(entries.map(({ id, title, active }) => ({ id, title, active }))).toEqual([
      { id: 'a', title: 'Scraper', active: false },
      { id: 'b', title: 'Forecast', active: false },
    ]);
  });

  test('a synthetic notice in the run becomes a synthetic row with its first line as title', ({ expect }) => {
    const notice = ContentBlock.Text.make({
      text: 'Mode: supervisor. Plan, do not work.\n\nTools available now: step_add, start_work.',
      disposition: 'synthetic',
    });
    const entries = toEntries([notice, call('a'), result('a', 'Add step')]);
    expect(entries.map(({ kind, title, text }) => ({ kind, title, text }))).toEqual([
      {
        kind: 'synthetic',
        title: 'Mode: supervisor. Plan, do not work.',
        text: 'Mode: supervisor. Plan, do not work.\n\nTools available now: step_add, start_work.',
      },
      { kind: 'call', title: 'Add step', text: undefined },
    ]);
  });
});

describe('entry info', () => {
  const info = (second: number, origin: 'local' | 'edge', duration?: number) => ({
    info: { created: new Date(second * 1_000).toISOString(), origin, ...(duration !== undefined ? { duration } : {}) },
  });

  test('a row sums the tokens of its call and result, and times the model and the execution apart', ({ expect }) => {
    const [entry] = toEntries([
      { ...call('a'), ...info(1, 'local', 500) },
      { ...result('a', 'Scraper'), ...info(3, 'edge', 2_000) },
    ]);
    const [unanswered] = toEntries([{ ...call('a'), ...info(1, 'local', 500) }]);
    expect(unanswered.info).toMatchObject({ modelDuration: 500 });
    expect(unanswered.info).not.toHaveProperty('executionDuration');
    expect(entry.info).toMatchObject({
      created: new Date(1_000).toISOString(),
      modelDuration: 500,
      executionDuration: 2_000,
    });
    expect(entry.info?.tokens).toBeGreaterThan(unanswered.info?.tokens ?? 0);
  });

  test('a result that cannot be timed leaves the row with the time of the model alone', ({ expect }) => {
    const [entry] = toEntries([
      { ...call('a'), ...info(1, 'local', 500) },
      { ...result('a', 'Scraper'), ...info(3, 'local') },
    ]);
    expect(entry.info).toMatchObject({ modelDuration: 500 });
    expect(entry.info).not.toHaveProperty('executionDuration');
  });

  test('a run without info has none', ({ expect }) => {
    expect(toEntries([call('a'), result('a', 'Scraper')])[0]).not.toHaveProperty('info');
  });
});

describe('openEntries', () => {
  test('an expanded run opens rows as they arrive and keeps closed the ones the reader closed', ({ expect }) => {
    const closed = new Set(['a']);
    expect(openEntries(toEntries([call('a'), call('b')]), closed, true)).toEqual(['b']);
    expect(openEntries(toEntries([call('a'), call('b'), call('c')]), closed, true)).toEqual(['b', 'c']);
  });

  test('otherwise only the rows the reader opened are open', ({ expect }) => {
    const entries = toEntries([call('a'), call('b')]);
    expect(openEntries(entries, new Set(), false)).toEqual([]);
    expect(openEntries(entries, new Set(['b']), false)).toEqual(['b']);
  });
});
