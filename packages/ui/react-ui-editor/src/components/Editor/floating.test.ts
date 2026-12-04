//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { FLOATING_GUTTER, floatingTop } from './floating.ts';

describe('floatingTop', () => {
  const viewport = 800;
  const height = 40;

  test('the toolbar stands beside the editor on its side, and on the other where that side has no room', ({
    expect,
  }) => {
    const anchor = { top: 200, bottom: 400 };
    expect(floatingTop({ side: 'top', anchor, height, viewport })).toBe(200 - height - FLOATING_GUTTER);
    expect(floatingTop({ side: 'bottom', anchor, height, viewport })).toBe(400 + FLOATING_GUTTER);
    // An editor at the window's top has no room over it, and one at its foot none under it.
    expect(floatingTop({ side: 'top', anchor: { top: 10, bottom: 400 }, height, viewport })).toBe(404);
    expect(floatingTop({ side: 'bottom', anchor: { top: 300, bottom: 790 }, height, viewport })).toBe(256);
  });

  test('the toolbar takes the other side where its own is outside the boundary', ({ expect }) => {
    const bounds = { top: 100, bottom: 700 };
    expect(floatingTop({ side: 'top', anchor: { top: 120, bottom: 400 }, height, viewport, bounds })).toBe(404);
    expect(floatingTop({ side: 'bottom', anchor: { top: 300, bottom: 680 }, height, viewport, bounds })).toBe(256);
  });

  test('where no side has room inside the boundary the toolbar stays inside it, over the editor', ({ expect }) => {
    const bounds = { top: 100, bottom: 500 };
    const anchor = { top: 110, bottom: 490 };
    const top = floatingTop({ side: 'top', anchor, height, viewport, bounds });
    expect(top).toBe(bounds.bottom - height);
    expect(top + height).toBeLessThanOrEqual(bounds.bottom);
    expect(floatingTop({ side: 'bottom', anchor, height, viewport, bounds })).toBe(bounds.top);
  });

  test('a boundary too low for the toolbar leaves it beside the editor, inside the window', ({ expect }) => {
    const bounds = { top: 100, bottom: 120 };
    expect(floatingTop({ side: 'bottom', anchor: { top: 100, bottom: 120 }, height, viewport, bounds })).toBe(56);
    expect(floatingTop({ side: 'bottom', anchor: { top: 700, bottom: 790 }, height, viewport })).toBe(656);
  });
});
