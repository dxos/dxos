//
// Copyright 2026 DXOS.org
//

import * as TokenX from 'tokenx';

import { type ContentBlock } from '@dxos/types';

/** Thousands abbreviated to one decimal, so the count stays one glance wide as a turn grows. */
export const formatTokens = (tokens: number): string =>
  tokens >= 1_000 ? `${(tokens / 1_000).toFixed(1)}k` : String(tokens);

/** Text up to this many characters is counted whole. */
const WHOLE_CHARS = 8_192;

/** Longer text is counted from this many slices, spread evenly over it. */
const SLICES = 16;
const SLICE_CHARS = WHOLE_CHARS / SLICES;

const estimate = (value: unknown): number => {
  if (value === undefined || value === null || value === '') {
    return 0;
  }
  return estimateText(typeof value === 'string' ? value : JSON.stringify(value));
};

/** Counted in bounded time, since a tool result can be hundreds of kilobytes and a row holds many. */
const estimateText = (text: string): number => {
  if (text.length <= WHOLE_CHARS) {
    return TokenX.estimateTokenCount(text);
  }
  const step = (text.length - SLICE_CHARS) / (SLICES - 1);
  let tokens = 0;
  for (let index = 0; index < SLICES; index++) {
    const start = Math.floor(index * step);
    tokens += TokenX.estimateTokenCount(text.slice(start, start + SLICE_CHARS));
  }
  return Math.round((tokens * text.length) / WHOLE_CHARS);
};

/**
 * Estimated tokens a block adds to the model's context, from the same estimator the preprocessor
 * budgets with, over a sample of a long block. Per-request usage covers a whole turn, so it cannot
 * be attributed to one block.
 */
export const estimateBlockTokens = (block: ContentBlock.Any): number => {
  switch (block._tag) {
    case 'text':
      return estimate(block.text);
    case 'reasoning':
      return estimate(block.reasoningText ?? block.redactedText);
    case 'toolCall':
      return estimate(block.name) + estimate(block.input);
    case 'toolResult':
      return estimate(block.error ?? block.result);
    case 'summary':
      return estimate(block.content);
    case 'suggestion':
      return estimate(block.text);
    // Runtime bookkeeping: never sent to the model.
    case 'status':
    case 'stats':
      return 0;
    default:
      return estimate(block);
  }
};

/** Total over a run of blocks. */
export const estimateTokens = (blocks: readonly ContentBlock.Any[]): number =>
  blocks.reduce((total, block) => total + estimateBlockTokens(block), 0);
