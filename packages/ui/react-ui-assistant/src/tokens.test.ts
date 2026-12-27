//
// Copyright 2026 DXOS.org
//

import * as TokenX from 'tokenx';
import { describe, test } from 'vitest';

import { type ContentBlock } from '@dxos/types';

import { estimateBlockTokens } from './tokens.ts';

const text = (value: string): ContentBlock.Text => ({ _tag: 'text', text: value });

/** Prose first and dense code after it, so that a sample of only one end would miss. */
const mixed = (chars: number): string => {
  const prose = 'The quick brown fox jumps over the lazy dog. '.repeat(chars / 90).slice(0, chars / 2);
  const code = '{"a":[1,2,3],"b":{"c":"x_y"}};'.repeat(chars / 60).slice(0, chars / 2);
  return prose + code;
};

describe('estimateBlockTokens', () => {
  test('counts a short block whole', ({ expect }) => {
    const value = mixed(4_000);
    expect(estimateBlockTokens(text(value))).toBe(TokenX.estimateTokenCount(value));
  });

  test('samples a long block to within a tenth of its whole count', ({ expect }) => {
    const value = mixed(400_000);
    const whole = TokenX.estimateTokenCount(value);
    expect(Math.abs(estimateBlockTokens(text(value)) - whole) / whole).toBeLessThan(0.1);
  });
});
