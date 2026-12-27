//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { FAILED_TEXT, PENDING_TEXT, settleOverdue } from './PendingReply.ts';

const NOW = Date.UTC(2026, 0, 1);

describe('settleOverdue', () => {
  test('marks only the overdue as failed, also beside a reply with the same text, and says when the next is due', ({
    expect,
  }) => {
    const messages = [
      make(PENDING_TEXT, 600, true),
      make(PENDING_TEXT, 600),
      make('Due Friday.', 600),
      make(PENDING_TEXT, 200, true),
      make(PENDING_TEXT, 10, true),
    ];
    expect(settleOverdue(messages, NOW)).toBe(10_000);
    const texts = [FAILED_TEXT, PENDING_TEXT, 'Due Friday.', PENDING_TEXT, PENDING_TEXT];
    expect(messages.map(Message.extractText)).toEqual(texts);

    expect(settleOverdue(messages, NOW + 10_000)).toBe(190_000);
    expect(settleOverdue(messages, NOW + 200_000)).toBeUndefined();
  });
});

const make = (text: string, age: number, pending = false) =>
  Message.make({
    sender: { role: 'assistant' },
    created: new Date(NOW - age * 1_000).toISOString(),
    blocks: [{ _tag: 'text', text, pending }],
  });
