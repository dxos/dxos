//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { metricsBlocks } from './metrics.ts';
import { sampleManifest } from './testing/sample.ts';

describe('metricsBlocks', () => {
  test('a stage has the chapter of the same step, and one that is not on camera has none', ({ expect }) => {
    const [{ perfcue, chapters }] = sampleManifest.demos;
    if (!perfcue) {
      throw new Error('The sample has no metrics.');
    }
    const blocks = metricsBlocks(perfcue.result, chapters);
    expect(blocks.map(({ name, chapter }) => [name, chapter])).toEqual([
      ['Play the opening', undefined],
      ['boot', undefined],
      ['create the game', 0],
      ['play 1. e4', 1],
    ]);
  });
});
