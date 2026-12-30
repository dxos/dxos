//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { formatType, shortenType } from './type-text.ts';

describe('shortenType', () => {
  test('an inline shape is the word object, and what holds it stays', ({ expect }) => {
    expect(shortenType('{ since: string; tags: string[] }')).toBe('object');
    expect(shortenType('{ name: string }[]')).toBe('object[]');
    expect(shortenType('Record<string, { at: { x: number } }>')).toBe('Record<string, object>');
  });

  test('a type with no shape is as it was', ({ expect }) => {
    expect(shortenType('Ref<Task>[]')).toBe('Ref<Task>[]');
  });
});

describe('formatType', () => {
  test('each property of a shape is on a line of its own, indented by its depth', ({ expect }) => {
    expect(formatType('{ since: string; at: { x: number; y: number } }')).toBe(
      ['{', '  since: string;', '  at: {', '    x: number;', '    y: number', '  }', '}'].join('\n'),
    );
  });
});
