//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type ContentBlock, Message } from '@dxos/types';

import { type PlanItem, keptTurnsFrom, planCompaction } from './compaction.ts';

const message = (role: 'user' | 'assistant' | 'tool', ...blocks: ContentBlock.Any[]) =>
  Message.make({ sender: { role }, blocks });

const turn = (index: number) => [
  message('user', { _tag: 'text', text: `Request ${index}.` }),
  message('assistant', { _tag: 'text', text: `Reply ${index}.` }),
];

const turns = (count: number) => Array.from({ length: count }, (_, index) => turn(index)).flat();

describe('keptTurnsFrom', () => {
  test('is where the fifth turn from the end starts, and the start when there are no more', () => {
    expect(keptTurnsFrom(turns(7))).toBe(4);
    expect(keptTurnsFrom(turns(5))).toBe(0);
    expect(keptTurnsFrom(turns(2))).toBe(0);
    expect(keptTurnsFrom([])).toBe(0);
  });

  test('a prompt that is only an image starts a turn, a synthetic notice does not', () => {
    const notice = message('user', { _tag: 'text', text: 'Other threads.', disposition: 'synthetic' });
    const image = message('user', { _tag: 'image', source: { type: 'http', url: 'https://example.com/a.png' } });
    expect(keptTurnsFrom([...turns(6), notice])).toBe(2);
    expect(keptTurnsFrom([...turns(6), image])).toBe(4);
  });
});

describe('planCompaction', () => {
  const call = { toolCallId: 'call', name: 'read', providerExecuted: false } as const;
  const prompt = (text: string): PlanItem => ({ message: message('user', { _tag: 'text', text }), tokens: 10 });
  /** Two old turns, then a turn whose one step has just returned, and the prompts queued while it ran. */
  const items = (queued: number): PlanItem[] => [
    ...turns(2).map((message) => ({ message, tokens: 20_000, part: 'main' })),
    prompt('Read it.'),
    {
      message: message('assistant', { _tag: 'toolCall', ...call, input: '{}' }),
      tokens: 10,
      part: 'turn',
      current: true,
    },
    {
      message: message('tool', { _tag: 'toolResult', ...call, result: '…' }),
      tokens: 10_000,
      part: 'turn',
      current: true,
    },
    ...Array.from({ length: queued }, (_, index) => prompt(`Queued ${index}.`)),
  ];
  const plan = (queued: number, total: number) =>
    planCompaction(items(queued), { total, limit: 80_000, target: 50_000, keep: 5_000, minimum: 5_000 });

  // 5 is as many turns as a compaction leaves whole, so with them the step is no longer among those.
  test.each([0, 4, 5, 9])('leaves the step just made whole with %i prompts queued after it', (queued) => {
    expect(plan(queued, 90_100)).toEqual([{ from: 0, to: 3 }]);
    // Also when the turns before it do not free enough.
    expect(plan(queued, 200_000)).toEqual([{ from: 0, to: 3 }]);
  });
});
