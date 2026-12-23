//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { getMessageSummary } from './text.ts';

const summarize = (text: string) =>
  getMessageSummary(Message.make({ sender: { name: 'Alice' }, blocks: [{ _tag: 'text', text }] }));

describe('getMessageSummary', () => {
  test('drops markdown marks and joins lines', ({ expect }) => {
    expect(summarize('# Plan\n\n- **Ship** `it`\n- see [the docs](https://dxos.org)')).toBe(
      'Plan Ship it see the docs',
    );
    expect(summarize('![chart](https://example.com/a.png)')).toBe('chart');
  });

  test('keeps text that only looks like a mark', ({ expect }) => {
    expect(summarize('snake_case is 2 * 3 - 1')).toBe('snake_case is 2 * 3 - 1');
  });

  test('is empty without text', ({ expect }) => {
    expect(getMessageSummary(Message.make({ sender: { name: 'Alice' } }))).toBe('');
  });
});
