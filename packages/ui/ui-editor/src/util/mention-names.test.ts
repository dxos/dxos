//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { findMentions } from './mention-names.ts';

describe('findMentions', () => {
  test('finds each listed name once, whatever its case', ({ expect }) => {
    expect(findMentions('@bob and @Ana Ruiz, then @Bob again', ['Ana Ruiz', 'Bob', 'Carol'])).toEqual([
      'Ana Ruiz',
      'Bob',
    ]);
  });

  test('takes the longest name', ({ expect }) => {
    expect(findMentions('@Jane Doe', ['Jane', 'Jane Doe'])).toEqual(['Jane Doe']);
  });

  test('ignores longer words, addresses and unlisted names', ({ expect }) => {
    expect(findMentions('@Bobby, me@Bob.com, @everyone', ['Bob'])).toEqual([]);
    expect(findMentions('@anyone', [])).toEqual([]);
  });
});
