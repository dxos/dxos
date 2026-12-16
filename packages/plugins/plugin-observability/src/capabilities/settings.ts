//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import * as Semaphore from 'effect/Semaphore';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as KvsStore from '@dxos/effect/KvsStore';
import { log } from '@dxos/log';
import * as Observability from '@dxos/observability/Observability';

import { ObservabilityCapabilities, type ObservabilityOptions, Settings } from '#types';

import { ObservabilityNamespace } from '../namespace.ts';

export type FollowSettingOptions = {
  registry: Registry.AtomRegistry;
  settings: Atom.Writable<Settings.Settings>;
  observability: () => Promise<Pick<Observability.Observability, 'enable' | 'disable' | 'enabled'>>;
  namespace: string;
};

/**
 * Keeps the exporters and the device-local opt-out flag in step with the `enabled` setting, whatever wrote it:
 * the settings panel, settings sync from another device, or a migration. The flag is the copy the exporters read
 * before plugins load. A flag that says opted out while the setting says on turns the setting off.
 *
 * @returns `ready`, settled once the startup check has run, and `unsubscribe`, which stops following.
 */
export const followSetting = ({ registry, settings, observability, namespace }: FollowSettingOptions) => {
  const lock = Semaphore.makeUnsafe(1);
  let applied: boolean | undefined;

  const apply = (enabled: boolean) =>
    Effect.gen(function* () {
      applied = enabled;
      const instance = yield* Effect.promise(observability);
      // PostHog records every opt-in, so an enable with nothing off is skipped.
      if (!enabled) {
        yield* instance.disable();
      } else if (!instance.enabled) {
        yield* instance.enable();
      }
      yield* Effect.promise(() => Observability.storeObservabilityDisabled(namespace, !enabled));
    });

  const startup = Effect.gen(function* () {
    const { enabled } = registry.get(settings);
    if (enabled && (yield* Effect.promise(() => Observability.isObservabilityDisabled(namespace)))) {
      // The subscription applies the opt-out.
      registry.set(settings, { ...registry.get(settings), enabled: false });
    } else if (!enabled) {
      yield* apply(false);
    } else {
      applied = true;
    }
  });

  const run = (effect: Effect.Effect<void>) =>
    EffectEx.runPromise(lock.withPermits(1)(effect)).catch((err) => log.catch(err));

  const unsubscribe = registry.subscribe(settings, ({ enabled }) => {
    void run(Effect.suspend(() => (enabled === applied ? Effect.void : apply(enabled))));
  });
  const ready = run(startup);

  return { ready, unsubscribe };
};

export default Capability.makeModule(
  Effect.fnUntraced(function* ({ namespace, observability }: ObservabilityOptions.ObservabilityPluginOptions) {
    const settingsAtom = KvsStore.make({
      key: ObservabilityNamespace.key,
      schema: Settings.Settings,
      defaultValue: () => ({
        enabled: true,
      }),
    });

    const registry = yield* Capabilities.AtomRegistry;
    const { unsubscribe } = followSetting({ registry, settings: settingsAtom, observability, namespace });
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));

    return [
      Capability.contribute(ObservabilityCapabilities.Settings, settingsAtom),
      Capability.contribute(AppCapabilities.Settings, {
        prefix: ObservabilityNamespace.key,
        schema: Settings.Settings,
        atom: settingsAtom,
      }),
    ];
  }),
);
