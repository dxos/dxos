//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { revealScrollTop } from './reveal.ts';

describe('revealScrollTop', () => {
  const viewport = { top: 100, bottom: 600 };

  test('a card wholly in view does not scroll', ({ expect }) => {
    expect(revealScrollTop({ top: 150, bottom: 400 }, viewport, 0)).toBeUndefined();
  });

  test('a card below the fold scrolls until its bottom is in view, not just its top', ({ expect }) => {
    // Its top is already visible: `block: nearest` on the card when it was empty stopped here.
    expect(revealScrollTop({ top: 500, bottom: 800 }, viewport, 40)).toBe(240);
  });

  test('a card above the view scrolls until its top is in view', ({ expect }) => {
    expect(revealScrollTop({ top: 20, bottom: 300 }, viewport, 400)).toBe(320);
  });

  test('a card taller than the view is aligned to its top', ({ expect }) => {
    expect(revealScrollTop({ top: 300, bottom: 1400 }, viewport, 0)).toBe(200);
  });
});
