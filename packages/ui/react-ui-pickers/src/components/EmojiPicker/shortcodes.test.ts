//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { loadEmojiNames } from './shortcodes.ts';

describe('loadEmojiNames', () => {
  test('names every emoji, with its aliases', async ({ expect }) => {
    const names = await loadEmojiNames();
    expect(names.length).toBeGreaterThan(1_800);
    expect(names).toContainEqual({ emoji: '🥑', names: ['avocado'] });
    expect(names.find(({ names }) => names.includes('laughing'))?.names).toContain('satisfied');
    expect(names.every(({ emoji }) => emoji.length > 0)).toBe(true);
  });
});
