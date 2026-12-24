//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test, vi } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as DeckPlugin from '#meta';
import { DeckCapabilities } from '#types';

await Harness.preload({ plugins: [DeckPlugin.make()] });

const card = (name: string) =>
  ({
    kind: 'card',
    title: name,
    subject: { name },
    state: true,
    side: 'top',
    variant: 'virtual',
    anchor: { name },
  }) as const;

const close = { kind: 'base', state: false, variant: 'virtual', anchor: {} } as const;

describe('LayoutOperation.UpdatePopover', () => {
  test('a close keeps what the popover is showing until its exit has run', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [DeckPlugin.make()] });
    const read = () => harness.get(Capabilities.AtomRegistry).get(harness.get(DeckCapabilities.EphemeralState));

    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, card('leaving')));
    const shown = read();
    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, close));
    expect(read()).toEqual({ ...shown, popoverOpen: false });

    await vi.waitFor(() => expect(read().popoverContent).toBeNull(), { timeout: 2_000 });
    expect(read().popoverAnchor).toBeUndefined();
    expect(read().popoverSide).toBeUndefined();
  });

  test('a popover opened while the last one is leaving is not cleared by it', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [DeckPlugin.make()] });
    const read = () => harness.get(Capabilities.AtomRegistry).get(harness.get(DeckCapabilities.EphemeralState));

    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, card('leaving')));
    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, close));
    await harness.runPromise(
      Operation.invoke(LayoutOperation.UpdatePopover, { subject: 'dxn:test:arriving', anchorId: 'row' }),
    );

    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(read().popoverOpen).toBe(true);
    expect(read().popoverContent).toMatchObject({ component: 'dxn:test:arriving' });
    expect(read().popoverAnchorId).toBe('row');
    expect(read().popoverAnchor).toBeUndefined();
  });

  test('a popover that is leaving is not cleared by the one before it, though neither has content', async ({
    expect,
  }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [DeckPlugin.make()] });
    const read = () => harness.get(Capabilities.AtomRegistry).get(harness.get(DeckCapabilities.EphemeralState));
    const unresolved = (name: string) => ({ ...card(name), subject: undefined });

    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, unresolved('first')));
    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, close));
    await new Promise((resolve) => setTimeout(resolve, 120));
    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, unresolved('second')));
    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, close));

    // Past the first one's cleanup, and short of the second's.
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(read().popoverTitle).toBe('second');
    await vi.waitFor(() => expect(read().popoverTitle).toBeUndefined(), { timeout: 2_000 });
  });

  test('opening an object closes a card but not a rename', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [DeckPlugin.make()] });
    const read = () => harness.get(Capabilities.AtomRegistry).get(harness.get(DeckCapabilities.EphemeralState));

    // Opening reads and writes the URL, which node has none of.
    vi.stubGlobal('window', {
      location: new URL('http://localhost/'),
      history: { pushState: () => {}, replaceState: () => {} },
    });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await harness.runPromise(Operation.invoke(LayoutOperation.UpdatePopover, card('leaving')));
    await harness.runPromise(Operation.invoke(LayoutOperation.Open, { subject: ['root/test'] }));
    expect(read().popoverOpen).toBe(false);

    await harness.runPromise(
      Operation.invoke(LayoutOperation.UpdatePopover, {
        kind: 'rename',
        subject: 'dxn:test:rename',
        anchorId: 'row',
      }),
    );
    await harness.runPromise(Operation.invoke(LayoutOperation.Open, { subject: ['root/other'] }));
    expect(read().popoverOpen).toBe(true);
  });
});
