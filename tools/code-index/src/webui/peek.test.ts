//
// Copyright 2026 DXOS.org
//
// @vitest-environment jsdom

import { describe, test } from 'vitest';

import { type Peek, makePeeker } from './peek.ts';

const anchor = { left: 1, top: 2, bottom: 3 };

/** Real timers: a few milliseconds of delay stand in for the UI's. */
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

describe('makePeeker', () => {
  test('a name opens only once ⌘ has rested on it, and passing over another opens nothing', async ({ expect }) => {
    const seen: (Peek | undefined)[] = [];
    const peeker = makePeeker((peek) => seen.push(peek), 30, 30);
    peeker.hover('Box', anchor);
    await wait(10);
    peeker.hover('Db', anchor);
    await wait(10);
    peeker.hover('Db', anchor);
    expect(seen).toEqual([]);
    await wait(40);
    expect(seen).toEqual([{ name: 'Db', anchor }]);
  });

  test('leaving closes after a grace, the popup holds it open, and close is at once', async ({ expect }) => {
    const seen: (Peek | undefined)[] = [];
    const peeker = makePeeker((peek) => seen.push(peek), 5, 30);
    peeker.hover('Box', anchor);
    await wait(20);
    peeker.leave();
    peeker.enter();
    // The code reports the pointer leaving it after it is already in the popup.
    peeker.leave();
    await wait(50);
    expect(seen).toEqual([{ name: 'Box', anchor }]);
    peeker.exit();
    await wait(50);
    expect(seen).toEqual([{ name: 'Box', anchor }, undefined]);
    peeker.hover('Db', anchor);
    await wait(20);
    peeker.close();
    expect(seen.at(-1)).toBeUndefined();
    expect(seen).toHaveLength(4);
  });
});
