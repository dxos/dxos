//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { FAILED_TEXT, PENDING_TEXT, settlePending } from './pending.ts';

const NOW = Date.UTC(2026, 0, 1);

const make = (text: string, age: number, role: 'assistant' | 'user' = 'assistant') =>
  Message.make({
    sender: { role },
    created: new Date(NOW - age * 1_000).toISOString(),
    blocks: [{ _tag: 'text', text }],
  });

describe('settlePending', () => {
  test('marks only the overdue as failed, and says when the next is due', ({ expect }) => {
    const messages = [
      make(PENDING_TEXT, 600),
      make(PENDING_TEXT, 600, 'user'),
      make('Due Friday.', 600),
      make(PENDING_TEXT, 200),
      make(PENDING_TEXT, 10),
    ];
    expect(settlePending(messages, NOW)).toBe(10_000);
    const texts = [FAILED_TEXT, PENDING_TEXT, 'Due Friday.', PENDING_TEXT, PENDING_TEXT];
    expect(messages.map(Message.extractText)).toEqual(texts);

    expect(settlePending(messages, NOW + 10_000)).toBe(190_000);
    expect(settlePending(messages, NOW + 200_000)).toBeUndefined();
  });
});
