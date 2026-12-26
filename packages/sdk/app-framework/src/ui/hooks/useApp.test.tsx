//
// Copyright 2025 DXOS.org
//

import { assert, describe, it } from '@effect/vitest';
import { render, waitFor } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import React from 'react';
import { onTestFinished, vi } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { ActivationEvents, Capabilities } from '../../common/index.ts';
import { Capability, Plugin, PluginManager } from '../../core/index.ts';
import { PluginManagerError } from '../../core/plugin-manager/errors.ts';
import { usePluginManager } from '../components/PluginManager/PluginManagerProvider.ts';
import { STARTUP_WATCHDOG_TICK_MS } from './startup-watchdog.ts';
import { STARTUP_FAILED_EVENT, type StartupDiagnostics, type UseAppOptions, useApp } from './useApp.tsx';

const String = Capability.makeSingleton<{ string: string }>()('org.dxos.test.string');
const testMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.test'), name: 'Test', tags: ['system'] });

const pluginLoader = (plugins: Plugin.Plugin[]) =>
  Effect.fn(function* (id: string) {
    const plugin = plugins.find((plugin) => plugin.meta.profile.key === id);
    if (!plugin) {
      return yield* Effect.fail(new PluginManagerError({ message: `Plugin not found: ${id}` }));
    }
    return { plugin };
  });

const TestHost = ({ manager }: { manager: PluginManager.PluginManager }) => {
  const App = useApp({ pluginManager: manager });
  return <App />;
};

const TimedHost = ({ manager }: { manager: PluginManager.PluginManager }) => {
  const App = useApp({ pluginManager: manager, timeout: 100 });
  return <App />;
};

describe('useApp startup failure reporting', () => {
  it.effect('a completed boot never times out', () =>
    Effect.gen(function* () {
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Hello',
          activatesOn: ActivationEvents.Startup,
          provides: [String],
          activate: () => Effect.succeed([Capability.contribute(String, { string: 'hello' })]),
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({ pluginLoader: pluginLoader([plugin]), plugins: [plugin] });
      const reported: StartupDiagnostics[] = [];
      const listener = (event: CustomEvent<StartupDiagnostics>) => reported.push(event.detail);
      window.addEventListener(STARTUP_FAILED_EVENT, listener);

      // Fake the watchdog's own timers (as `startup-watchdog.test.ts` does) so the "never times
      // out" window is asserted by advancing virtual time rather than waiting out real seconds;
      // installed before mount so the watchdog's `setInterval`/`performance.now` are fake from creation.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
      let unmount = () => {};
      try {
        ({ unmount } = render(<TimedHost manager={manager} />));
        yield* Effect.promise(() => waitFor(() => assert.isTrue(manager.getActive().length > 0)));
        vi.advanceTimersByTime(2 * STARTUP_WATCHDOG_TICK_MS);
      } finally {
        // Restore real timers even if the render/wait/advance above throws, so a failure here
        // can't leak fake timers into whichever test runs next in this worker.
        window.removeEventListener(STARTUP_FAILED_EVENT, listener);
        unmount();
        vi.useRealTimers();
      }

      assert.deepStrictEqual(reported, []);
    }),
  );

  it.effect('a module that fails to activate reports diagnostics on the error and the event', () =>
    Effect.gen(function* () {
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Failing',
          activatesOn: ActivationEvents.Startup,
          activate: () => Effect.fail(new PluginManagerError({ message: 'TEST: module failed' })),
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({ pluginLoader: pluginLoader([plugin]), plugins: [plugin] });
      manager.capabilities.contribute({
        interface: Capabilities.PluginManager,
        implementation: manager,
        module: 'org.dxos.app-framework.plugin-manager',
      });
      manager.capabilities.contribute({
        interface: Capabilities.AtomRegistry,
        implementation: manager.registry,
        module: 'org.dxos.app-framework.atom-registry',
      });

      const reported: StartupDiagnostics[] = [];
      const listener = (event: CustomEvent<StartupDiagnostics>) => reported.push(event.detail);
      window.addEventListener(STARTUP_FAILED_EVENT, listener);

      const { unmount } = render(<TestHost manager={manager} />);
      yield* Effect.promise(() => waitFor(() => assert.strictEqual(reported.length, 1)));
      window.removeEventListener(STARTUP_FAILED_EVENT, listener);
      unmount();

      assert.strictEqual(reported[0].startupFailureKind, 'module-error');
      assert.isString(reported[0].startupEventsFired);
      assert.isNumber(reported[0].startupTotalModules);
    }),
  );

  it.effect('the deadline names the modules still in flight, not the last one to start', () =>
    Effect.gen(function* () {
      vi.stubEnv('DEV', false);
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'NeverResolves',
          activatesOn: ActivationEvents.Startup,
          activate: () => Effect.never,
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({ pluginLoader: pluginLoader([plugin]), plugins: [plugin] });
      manager.capabilities.contribute({
        interface: Capabilities.PluginManager,
        implementation: manager,
        module: 'org.dxos.app-framework.plugin-manager',
      });
      manager.capabilities.contribute({
        interface: Capabilities.AtomRegistry,
        implementation: manager.registry,
        module: 'org.dxos.app-framework.atom-registry',
      });

      const reported: StartupDiagnostics[] = [];
      const listener = (event: CustomEvent<StartupDiagnostics>) => reported.push(event.detail);
      window.addEventListener(STARTUP_FAILED_EVENT, listener);

      const { unmount } = render(<TimedHost manager={manager} />);
      yield* Effect.promise(() => waitFor(() => assert.strictEqual(reported.length, 1), { timeout: 5_000 }));
      window.removeEventListener(STARTUP_FAILED_EVENT, listener);
      unmount();
      vi.unstubAllEnvs();

      assert.strictEqual(reported[0].startupFailureKind, 'timeout');
      assert.include(reported[0].startupInFlightModules, 'NeverResolves');
    }),
  );
});

describe('useApp boot gate', () => {
  it.effect('a pending gate keeps the shell unmounted past startup until it releases', () =>
    Effect.gen(function* () {
      const gate = Atom.make<Capabilities.BootGateState>({ pending: true }).pipe(Atom.keepAlive);
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Gate',
          activatesOn: ActivationEvents.Startup,
          provides: [Capabilities.BootGate, Capabilities.ReactRoot],
          activate: () =>
            Effect.succeed([
              Capability.contribute(Capabilities.BootGate, { id: 'test', state: gate }),
              Capability.contribute(Capabilities.ReactRoot, { id: 'root', root: () => <div>shell</div> }),
            ]),
        }),
        Plugin.make,
      )();
      const manager = PluginManager.make({ pluginLoader: pluginLoader([plugin]), plugins: [plugin] });

      const view = render(<TestHost manager={manager} />);
      yield* Effect.promise(() => waitFor(() => assert.isTrue(manager.getActive().length > 0)));
      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 200)));
      assert.isNull(view.queryByText('shell'));

      manager.registry.set(gate, { pending: false });
      yield* Effect.promise(() => waitFor(() => assert.isNotNull(view.queryByText('shell'))));
      view.unmount();
      yield* manager.shutdown();
    }),
  );
});

describe('useApp saved plugins', () => {
  const ENABLED = 'org.dxos.app-framework.enabled';
  const OFFERED = 'org.dxos.app-framework.offered-defaults';
  const [first, second] = ['org.dxos.plugin.first', 'org.dxos.plugin.second'];

  let running: PluginManager.PluginManager | undefined;
  const Root = ({ name }: { name: string }) => {
    running = usePluginManager();
    return <div>{name}</div>;
  };

  /** Each plugin draws its own key, so what is on the page is what was enabled. */
  const plugins = [first, second].map((key) =>
    Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name: key })).pipe(
      Plugin.addModule({
        id: 'Root',
        activatesOn: ActivationEvents.Startup,
        provides: [Capabilities.ReactRoot],
        activate: () =>
          Effect.succeed([Capability.contribute(Capabilities.ReactRoot, { id: key, root: () => <Root name={key} /> })]),
      }),
      Plugin.make,
    )(),
  );

  const Host = (props: Pick<UseAppOptions, 'defaults' | 'recentDefaults' | 'cacheEnabled' | 'safeMode'>) => {
    const App = useApp({ plugins, ...props });
    return <App />;
  };

  const seed = (values: Record<string, string[]>) => {
    localStorage.clear();
    onTestFinished(() => localStorage.clear());
    Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
  };

  const read = (key: string): string[] | null => JSON.parse(localStorage.getItem(key) ?? 'null');

  // Outside the components: a new array each render would be a new set of defaults.
  const defaults = [first, second];
  const recentDefaults = [second];

  it('a new default is enabled once in a profile with a saved list', async () => {
    seed({ [ENABLED]: [first], [OFFERED]: [first] });
    const view = render(<Host defaults={defaults} cacheEnabled />);
    await view.findByText(second);
    assert.deepStrictEqual(read(ENABLED), [first, second]);
    assert.deepStrictEqual(read(OFFERED), [first, second]);
    view.unmount();

    localStorage.setItem(ENABLED, JSON.stringify([first]));
    const again = render(<Host defaults={defaults} cacheEnabled />);
    await again.findByText(first);
    assert.isNull(again.queryByText(second));
    assert.deepStrictEqual(read(ENABLED), [first]);
    again.unmount();
  });

  it('a profile with no record is offered the recent defaults', async () => {
    seed({ [ENABLED]: [first] });
    const view = render(<Host defaults={defaults} recentDefaults={recentDefaults} cacheEnabled />);
    await view.findByText(second);
    assert.deepStrictEqual(read(ENABLED), [first, second]);
    assert.deepStrictEqual(read(OFFERED), [first, second]);
    view.unmount();
  });

  it('storage that refuses a write does not stop the app, and the default is offered again', async () => {
    seed({ [ENABLED]: [first], [OFFERED]: [first] });
    const write = Storage.prototype.setItem;
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === ENABLED) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      write.call(this, key, value);
    });
    onTestFinished(() => refused.mockRestore());
    const view = render(<Host defaults={defaults} cacheEnabled />);
    await view.findByText(second);
    assert.isTrue(refused.mock.calls.some(([key]) => key === ENABLED));
    assert.deepStrictEqual(read(ENABLED), [first]);
    assert.deepStrictEqual(read(OFFERED), [first]);
    view.unmount();
  });

  it('a default turned off stays off, though its offer could not be saved at the start', async () => {
    seed({ [ENABLED]: [first], [OFFERED]: [first] });
    const write = Storage.prototype.setItem;
    let full = true;
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === OFFERED && full) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      write.call(this, key, value);
    });
    onTestFinished(() => refused.mockRestore());
    const view = render(<Host defaults={defaults} cacheEnabled />);
    await view.findByText(second);
    assert.deepStrictEqual(read(OFFERED), [first]);
    full = false;
    assert.isDefined(running);
    await EffectEx.runPromise(running.disable(second));
    assert.deepStrictEqual(read(ENABLED), [first]);
    view.unmount();

    const again = render(<Host defaults={defaults} cacheEnabled />);
    await again.findByText(first);
    assert.isNull(again.queryByText(second));
    again.unmount();
  });

  it('a damaged record is taken as none', async () => {
    for (const damaged of ['{', '{}', '[1]']) {
      seed({ [ENABLED]: [first] });
      localStorage.setItem(OFFERED, damaged);
      const view = render(<Host defaults={defaults} recentDefaults={recentDefaults} cacheEnabled />);
      await view.findByText(second);
      assert.deepStrictEqual(read(OFFERED), [first, second]);
      view.unmount();
    }
  });

  it('safe mode, and an app that saves nothing, offer nothing', async () => {
    seed({ [ENABLED]: [first], [OFFERED]: [first] });
    const safe = render(<Host defaults={defaults} cacheEnabled safeMode />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.isNull(safe.queryByText(second));
    safe.unmount();
    const unsaved = render(<Host defaults={defaults} />);
    await unsaved.findByText(second);
    unsaved.unmount();
    assert.deepStrictEqual(read(ENABLED), [first]);
    assert.deepStrictEqual(read(OFFERED), [first]);
  });
});

describe('useApp cleanup integration', () => {
  it.effect('external manager is not shut down when useApp does not own it', () =>
    Effect.gen(function* () {
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Hello',
          activatesOn: ActivationEvents.Startup,
          provides: [String],
          activate: () => Effect.succeed([Capability.contribute(String, { string: 'hello' })]),
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({
        pluginLoader: pluginLoader([plugin]),
        plugins: [plugin],
      });

      manager.capabilities.contribute({
        interface: Capabilities.PluginManager,
        implementation: manager,
        module: 'org.dxos.app-framework.plugin-manager',
      });
      manager.capabilities.contribute({
        interface: Capabilities.AtomRegistry,
        implementation: manager.registry,
        module: 'org.dxos.app-framework.atom-registry',
      });

      const view = yield* Effect.promise(() => Promise.resolve(render(<TestHost manager={manager} />)));
      yield* Effect.promise(() =>
        waitFor(() => {
          assert.strictEqual(manager.capabilities.getAll(Capabilities.PluginManager).length, 1);
          assert.strictEqual(manager.capabilities.getAll(Capabilities.AtomRegistry).length, 1);
          assert.strictEqual(manager.capabilities.getAll(String).length, 1);
          assert.isTrue(manager.getActive().length > 0);
        }),
      );

      yield* Effect.promise(() => Promise.resolve(view.unmount()));
      yield* Effect.promise(() =>
        waitFor(() => {
          assert.strictEqual(manager.capabilities.getAll(Capabilities.PluginManager).length, 1);
          assert.strictEqual(manager.capabilities.getAll(Capabilities.AtomRegistry).length, 1);
          assert.strictEqual(manager.capabilities.getAll(String).length, 1);
          assert.isTrue(manager.getActive().length > 0);
        }),
      );

      yield* manager.shutdown();

      assert.strictEqual(manager.capabilities.getAll(Capabilities.PluginManager).length, 1);
      assert.strictEqual(manager.capabilities.getAll(Capabilities.AtomRegistry).length, 1);
      assert.strictEqual(manager.capabilities.getAll(String).length, 0);
      assert.deepStrictEqual(manager.getActive(), []);
    }),
  );

  it.effect('shutdown deactivates modules and clears bookkeeping', () =>
    Effect.gen(function* () {
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Hello',
          activatesOn: ActivationEvents.Startup,
          provides: [String],
          activate: () => Effect.succeed([Capability.contribute(String, { string: 'hello' })]),
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({
        pluginLoader: pluginLoader([plugin]),
        plugins: [plugin],
      });

      manager.capabilities.contribute({
        interface: Capabilities.PluginManager,
        implementation: manager,
        module: 'org.dxos.app-framework.plugin-manager',
      });
      manager.capabilities.contribute({
        interface: Capabilities.AtomRegistry,
        implementation: manager.registry,
        module: 'org.dxos.app-framework.atom-registry',
      });
      yield* manager.activate(ActivationEvents.Startup);

      assert.strictEqual(manager.capabilities.getAll(String).length, 1);
      assert.isTrue(manager.getActive().length > 0);

      yield* manager.shutdown();

      assert.strictEqual(manager.capabilities.getAll(String).length, 0);
      assert.deepStrictEqual(manager.getActive(), []);
      assert.deepStrictEqual(manager.getEventsFired(), []);
    }),
  );

  it.effect('shutdown is idempotent when called multiple times', () =>
    Effect.gen(function* () {
      const plugin = Plugin.define(testMeta).pipe(
        Plugin.addModule({
          id: 'Hello',
          activatesOn: ActivationEvents.Startup,
          provides: [String],
          activate: () => Effect.succeed([Capability.contribute(String, { string: 'hello' })]),
        }),
        Plugin.make,
      )();

      const manager = PluginManager.make({
        pluginLoader: pluginLoader([plugin]),
        plugins: [plugin],
      });

      manager.capabilities.contribute({
        interface: Capabilities.PluginManager,
        implementation: manager,
        module: 'org.dxos.app-framework.plugin-manager',
      });
      yield* manager.activate(ActivationEvents.Startup);

      yield* manager.shutdown();
      assert.deepStrictEqual(manager.getActive(), []);

      // Second shutdown should succeed without error.
      const result = yield* manager.shutdown();
      assert.isTrue(result);
      assert.deepStrictEqual(manager.getActive(), []);
    }),
  );
});
