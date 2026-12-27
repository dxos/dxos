//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Observability from '@dxos/observability/Observability';

import { type Settings } from '#types';

import { followSetting } from './settings.ts';

describe('followSetting', () => {
  let namespace: string;
  beforeEach(() => {
    namespace = mkdtempSync(join(tmpdir(), 'settings-test-'));
  });
  afterEach(() => rmSync(namespace, { recursive: true, force: true }));

  // The reported state: settings sync wrote `enabled: false` and nothing wrote the flag.
  test('setting off with the flag unset disables the exporters and writes the flag', async ({ expect }) => {
    const { observability, ready, unsubscribe } = setup(namespace, { enabled: false });
    await ready;

    expect(observability.enabled).toBe(false);
    expect(await Observability.isObservabilityDisabled(namespace)).toBe(true);
    unsubscribe();
  });

  test('setting off written later disables the exporters', async ({ expect }) => {
    const { registry, atom, observability, ready, unsubscribe } = setup(namespace, { enabled: true });
    await ready;
    expect(observability.calls).toEqual([]);

    registry.set(atom, { enabled: false });
    await expect.poll(() => observability.enabled).toBe(false);
    await expect.poll(() => Observability.isObservabilityDisabled(namespace)).toBe(true);
    unsubscribe();
  });

  test('an opt-out flag at startup turns the setting off', async ({ expect }) => {
    await Observability.storeObservabilityDisabled(namespace, true);
    const { registry, atom, observability, ready, unsubscribe } = setup(namespace, { enabled: true });
    await ready;

    expect(registry.get(atom).enabled).toBe(false);
    await expect.poll(() => observability.calls).toEqual(['disable']);
    unsubscribe();
  });

  test('setting on written later clears the flag', async ({ expect }) => {
    const { registry, atom, observability, ready, unsubscribe } = setup(namespace, { enabled: false });
    await ready;

    registry.set(atom, { enabled: true });
    await expect.poll(() => observability.enabled).toBe(true);
    await expect.poll(() => Observability.isObservabilityDisabled(namespace)).toBe(false);
    unsubscribe();
  });
});

/** Stands in for the exporters: `enabled` is what they would report. */
const makeObservability = (enabled = true) => {
  const calls: string[] = [];
  return {
    calls,
    get enabled() {
      return enabled;
    },
    enable: () =>
      Effect.sync(() => {
        calls.push('enable');
        enabled = true;
      }),
    disable: () =>
      Effect.sync(() => {
        calls.push('disable');
        enabled = false;
      }),
  };
};

const setup = (namespace: string, settings: Settings.Settings, observability = makeObservability()) => {
  const registry = Registry.make();
  const atom = Atom.make<Settings.Settings>(settings).pipe(Atom.keepAlive);
  const follower = followSetting({ registry, settings: atom, observability: async () => observability, namespace });
  return { registry, atom, observability, ...follower };
};
