//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import * as Semaphore from 'effect/Semaphore';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Observability from '@dxos/observability/Observability';

import { ObservabilityCapabilities, type Settings } from '#types';

export type FollowSettingOptions = {
  registry: Registry.AtomRegistry;
  settings: Atom.Writable<Settings.Settings>;
  observability: Pick<Observability.Observability, 'enable' | 'disable' | 'enabled'>;
  namespace: string;
};

/**
 * Makes the `enabled` setting decide whether this device sends telemetry, whatever wrote it: the settings
 * UI, settings sync from another device, or a migration. The device-local opt-out flag is only a copy that
 * the exporters read before plugins load, so every change of the setting is written through to it.
 *
 * A disagreement found at startup resolves to off: a flag that says opted out while the setting says on
 * turns the setting off.
 *
 * @returns `ready`, settled once the startup check has run, and `unsubscribe`, which stops following.
 */
export const followSetting = ({ registry, settings, observability, namespace }: FollowSettingOptions) => {
  const lock = Semaphore.makeUnsafe(1);
  let applied: boolean | undefined;

  const flagged = Effect.promise(() => Observability.isObservabilityDisabled(namespace));

  // Disabling twice is harmless; enabling is skipped when nothing is off, since PostHog records every opt-in.
  const apply = (enabled: boolean) =>
    Effect.gen(function* () {
      if (enabled) {
        if (observability.enabled && !(yield* flagged)) {
          return;
        }
        yield* observability.enable();
      } else {
        yield* observability.disable();
      }
      yield* Effect.promise(() => Observability.storeObservabilityDisabled(namespace, !enabled));
    });

  const startup = Effect.gen(function* () {
    const { enabled } = registry.get(settings);
    if (enabled && (yield* flagged)) {
      // The change this write triggers applies the opt-out.
      registry.set(settings, { ...registry.get(settings), enabled: false });
      return;
    }
    applied = enabled;
    if (!enabled) {
      yield* apply(false);
    }
  });

  const onChange = (value: Settings.Settings) =>
    Effect.gen(function* () {
      if (value.enabled === applied) {
        return;
      }
      applied = value.enabled;
      yield* apply(value.enabled);
    });

  const unsubscribe = registry.subscribe(settings, (value) => {
    void EffectEx.runPromise(lock.withPermits(1)(onChange(value))).catch((err) => log.catch(err));
  });
  const ready = EffectEx.runPromise(lock.withPermits(1)(startup)).catch((err) => log.catch(err));

  return { ready, unsubscribe };
};

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const registry = yield* Capabilities.AtomRegistry;
    const settings = yield* ObservabilityCapabilities.Settings;
    const observability = yield* ObservabilityCapabilities.Observability;
    const namespace = yield* ObservabilityCapabilities.Namespace;

    const { unsubscribe } = followSetting({ registry, settings, observability, namespace });
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));
    return [];
  }),
);
