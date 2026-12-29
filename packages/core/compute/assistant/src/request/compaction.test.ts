//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type ContentBlock, Message } from '@dxos/types';

import { keptTurnsFrom } from './compaction.ts';

const message = (role: 'user' | 'assistant', ...blocks: ContentBlock.Any[]) =>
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
