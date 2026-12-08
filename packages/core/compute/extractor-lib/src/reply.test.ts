//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { replyPrompt } from './reply.ts';

const makeMessage = (name: string, text: string) =>
  Message.make({ sender: { name }, blocks: [{ _tag: 'text', text }] });

describe('replyPrompt', () => {
  test('addresses the sender and carries the thread oldest first', ({ expect }) => {
    const prompt = replyPrompt({
      thread: [makeMessage('Carol', 'Are you free Tuesday?'), makeMessage('Carol', 'Or Wednesday?')],
      sender: 'Carol',
    });
    expect(prompt).toContain('addressed to Carol');
    expect(prompt.indexOf('Are you free Tuesday?')).toBeLessThan(prompt.indexOf('Or Wednesday?'));
    expect(prompt).not.toContain('Known facts');
  });

  test('includes facts only when there are some', ({ expect }) => {
    const prompt = replyPrompt({
      thread: [makeMessage('Bob', 'Paid?')],
      sender: 'Bob',
      facts: '- Bob — works at — Northwind',
    });
    expect(prompt).toContain('Known facts about the participants:\n- Bob — works at — Northwind');
  });
});
