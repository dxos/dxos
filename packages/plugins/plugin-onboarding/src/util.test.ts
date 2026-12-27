//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, onTestFinished, test, vi } from 'vitest';

import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import { Context } from '@dxos/context';

import { whenAtom, whenDeviceKnown, whenPageVisible } from './util.ts';

describe('whenPageVisible', () => {
  test('a hidden page resolves at once when the context is already disposed', async ({ expect }) => {
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'hidden' }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const ctx = new Context();
    await ctx.dispose();

    await expect(whenPageVisible(ctx)).resolves.toBeUndefined();
  });
});

describe('whenAtom', () => {
  test('stops waiting when the context is disposed', async ({ expect }) => {
    const ctx = new Context();
    const done = vi.fn();
    const waiting = whenAtom(ctx, Registry.make(), Atom.make(true), (open) => !open).then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();

    await ctx.dispose();
    await waiting;
  });
});

describe('whenDeviceKnown', () => {
  test('waits for the device, which arrives after the identity, but not forever', async ({ expect }) => {
    const builder = new TestBuilder();
    const client = new Client({ services: builder.createLocalClientServices() });
    await client.initialize();
    onTestFinished(async () => {
      await client.destroy();
      await builder.destroy();
    });
    const ctx = new Context();
    await whenDeviceKnown(ctx, client, { timeout: 10 });
    expect(client.halo.device).toBeUndefined();

    const disposed = new Context();
    const waiting = whenDeviceKnown(disposed, client, { timeout: 60_000 });
    await disposed.dispose();
    await waiting;
    expect(client.halo.device).toBeUndefined();

    const device = whenDeviceKnown(ctx, client, { timeout: 5_000 }).then(() => client.halo.device);
    await client.halo.createIdentity();
    expect(await device).toBeDefined();
  });
});
