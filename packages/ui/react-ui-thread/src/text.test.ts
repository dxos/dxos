//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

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

  test('drops emphasis, and an address with parentheses', ({ expect }) => {
    expect(summarize('*urgent* _update_ and __more__')).toBe('urgent update and more');
    expect(summarize('[manual](https://example.com/a_(b)) here')).toBe('manual here');
    expect(summarize('[Q4 \\[draft\\]](echo:///id)')).toBe('Q4 [draft]');
    expect(summarize('*.ts and *.tsx, 5*3*2')).toBe('*.ts and *.tsx, 5*3*2');
  });

  test.each(['[', '[a](', '\\[', '\n', '*a', '_a '])('takes linear time for repeated %j', (unit) => {
    const start = performance.now();
    summarize(unit.repeat(50_000));
    expect(performance.now() - start).toBeLessThan(500);
  });

  test('is empty without text', ({ expect }) => {
    expect(getMessageSummary(Message.make({ sender: { name: 'Alice' } }))).toBe('');
  });
});
