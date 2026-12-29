//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as RpcServer from 'effect/rpc/RpcServer';
import * as Scope from 'effect/Scope';

import { LayerStack } from '@dxos/compute-runtime';
import { Config, ConfigService } from '@dxos/config';
import * as Hook from '@dxos/effect/Hook';
import { BaseError } from '@dxos/errors';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { RpcRouter } from '@dxos/rpc';
import { markMilestone } from '@dxos/util';
import * as Worker from '@dxos/worker-framework/Worker';

import * as Capabilities from '../common/capabilities.ts';
import type * as Capability from '../core/capability.ts';
import * as PluginManager from '../core/plugin-manager/index.ts';
import * as Plugin from '../core/plugin.ts';
import * as WorkerCapabilities from './WorkerCapabilities.ts';
import * as WorkerEvents from './WorkerEvents.ts';

export class WorkerPluginLoadError extends BaseError.extend(
  'WorkerPluginLoadError',
  'A worker plugin failed to load or activate.',
) {}

export type RunOptions = {
  /** Web Lock key gating storage ownership; every generation of the app's worker must share it. */
  storageLockKey: string;
  /** Whether the app is a native one, which the worker cannot tell: Tauri's globals do not reach it. */
  isNativeApp?: boolean;
  /** Plugins compiled into the worker entry; the modules the tab sends in `runtime.client.workerModules` join them. */
  plugins?: readonly Plugin.Plugin[];
  /** Runs once the tab's config arrives, before any plugin loads: the place for process-wide setup such as telemetry. */
  onBeforeStart?: (config: Config) => Effect.Effect<void>;
  /**
   * Runs once the stack is ready and every {@link WorkerEvents.StackReady} subscriber has finished, alongside
   * session admission rather than ahead of it, for the worker's lifetime. A failure is logged: neither its
   * duration nor its outcome may keep the worker from serving its tabs.
   */
  onStart?: (stack: LayerStack.LayerStack) => Effect.Effect<void, unknown>;
};

/** The worker modules the tab sent, as sent: one per module, each naming its plugin. */
type WorkerModuleEntry = NonNullable<NonNullable<Config['values']['runtime']>['client']>['workerModules'];

const toArity = (arity: string | undefined): Capability.Arity | undefined =>
  arity === 'single' || arity === 'multi' ? arity : undefined;

const toTags = (
  tags: readonly { identifier?: string; arity?: string }[] = [],
): Effect.Effect<Plugin.ManifestTag[], WorkerPluginLoadError> =>
  Effect.forEach(tags, ({ identifier, arity }) => {
    const parsed = toArity(arity);
    return identifier && parsed
      ? Effect.succeed({ identifier, arity: parsed })
      : Effect.fail(new WorkerPluginLoadError({ context: { identifier, arity } }));
  });

/**
 * One plugin per plugin key the tab's entries name, holding just those modules. Each activates on
 * {@link WorkerEvents.Startup}: an entry carries no activation spec, since `Capability.workerModule`
 * fixes it.
 */
const pluginsFromEntries = (entries: WorkerModuleEntry = []): Effect.Effect<Plugin.Plugin[], WorkerPluginLoadError> =>
  Effect.gen(function* () {
    const modules = new Map<string, Capability.Module<any>[]>();
    for (const { plugin, id, url, requires, provides } of entries) {
      if (!plugin || !id || !url) {
        return yield* Effect.fail(new WorkerPluginLoadError({ context: { plugin, id, url } }));
      }
      const module = Plugin.fromManifestModule({
        id,
        url,
        activatesOn: WorkerEvents.Startup,
        requires: yield* toTags(requires),
        provides: yield* toTags(provides),
      });
      modules.set(plugin, [...(modules.get(plugin) ?? []), module]);
    }
    return [...modules].map(([key, pluginModules]) =>
      Plugin.make(
        pluginModules.reduce(
          (builder, module) => Plugin.addModule(module)(builder),
          Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name: key })),
        ),
      )(),
    );
  });

/**
 * Runs a dedicated worker whose content is plugins. The worker itself provides only a hook bus
 * ({@link Hook.Controller}), an RPC router attached to every tab session, the config the tab sent,
 * and a layer stack built from the {@link Capabilities.ServiceProvider} its plugin modules contribute on
 * {@link WorkerEvents.Startup}. Everything else — which services, when to open them, what to do
 * per session — is a plugin's, through {@link WorkerCapabilities.Host} and {@link WorkerEvents}.
 */
export const run = ({
  storageLockKey,
  isNativeApp = false,
  plugins: builtIn = [],
  onBeforeStart,
  onStart,
}: RunOptions): void =>
  Worker.run({
    storageLockKey,
    createRuntime: ({ config: values, requestShutdown, reportStatus }) =>
      Effect.gen(function* () {
        markMilestone('worker.started');
        const config = new Config(values ?? {});
        const hooks = Hook.makeController();
        const router = yield* RpcRouter.make;
        const provideHooks = Effect.provideService(Hook.Controller, hooks);
        if (onBeforeStart) {
          yield* onBeforeStart(config);
        }

        const entries = config.values.runtime?.client?.workerModules;
        log('plugin-worker: loading modules', { modules: entries?.map(({ plugin, id }) => `${plugin}/${id}`) });
        const plugins = [...builtIn, ...(yield* pluginsFromEntries(entries))];
        const manager = PluginManager.make({
          pluginLoader: (id) =>
            Effect.fromNullishOr(plugins.find((plugin) => plugin.meta.profile.key === id)).pipe(
              Effect.map((plugin) => ({ plugin })),
              Effect.mapError(() => new WorkerPluginLoadError({ context: { id } })),
            ),
          plugins: [...plugins],
          core: plugins.map((plugin) => plugin.meta.profile.key),
        });
        // Registered before the stack's scope is forked, so on shutdown the stack closes first and
        // the modules that drive it deactivate after.
        yield* Effect.addFinalizer(() => manager.shutdown().pipe(Effect.orDie));
        // Owns the stack; a plugin may close it ahead of the worker, as a reset does before wiping storage.
        const stackScope = yield* Scope.fork(yield* Effect.scope);
        manager.capabilities.contribute({
          interface: WorkerCapabilities.Host,
          implementation: {
            config,
            isNativeApp,
            hooks,
            router,
            requestShutdown: (reason) => Effect.sync(() => requestShutdown(reason)),
            closeStack: Scope.close(stackScope, Exit.void),
            reportStatus,
          },
          module: 'org.dxos.app-framework.worker.host',
        });

        yield* manager
          .activate(WorkerEvents.Startup)
          .pipe(Effect.mapError((cause) => new WorkerPluginLoadError({ cause })));
        // The manager records a failed module instead of failing the wave; without its specs the
        // worker has nothing to serve, so a failure here fails init and the tab sees why.
        const [failure] = manager.getFailed();
        if (failure) {
          return yield* Effect.fail(
            new WorkerPluginLoadError({ context: { plugin: failure.id }, cause: failure.error }),
          );
        }

        // Collected once: a module activating later cannot add to a built stack.
        const layers = manager.capabilities.getAll(Capabilities.ServiceProvider);
        log('plugin-worker: building layer stack', { specs: layers.length });
        const stackContext = yield* Layer.build(
          LayerStack.layer({ layers, services: [ConfigService, Hook.Controller, RpcRouter.RpcRouter] }).pipe(
            Layer.provide(
              Layer.mergeAll(
                Layer.succeed(ConfigService, config),
                Layer.succeed(Hook.Controller, hooks),
                Layer.succeed(RpcRouter.RpcRouter, router),
              ),
            ),
          ),
        ).pipe(Scope.provide(stackScope));
        const stack = Context.get(stackContext, LayerStack.Service);
        // Builds the eager specs — rpc registrations, lifecycle subscriptions — which nothing resolves.
        yield* stack.init().pipe(Effect.orDie, Scope.provide(stackScope));
        yield* Hook.emit(WorkerEvents.StackReady, { stack }).pipe(provideHooks);
        markMilestone('worker.services-ready');
        if (onStart) {
          yield* onStart(stack).pipe(
            Effect.catchCause((cause) => Effect.sync(() => log.catch(cause))),
            Effect.forkScoped,
          );
        }
        log('plugin-worker: ready');

        let sessions = 0;
        return {
          createSession: Effect.fn('PluginWorker.createSession')(function* ({ clientId, isOwner }) {
            const appProtocol = yield* RpcServer.Protocol;
            const systemProtocol = yield* RpcClient.Protocol;
            yield* router.attach(appProtocol);
            sessions++;
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                sessions--;
                // A failing subscriber must not skip the shutdown check below.
                yield* Hook.emit(WorkerEvents.SessionClosed, { clientId, isOwner }).pipe(
                  provideHooks,
                  Effect.catchCause((cause) => Effect.sync(() => log.catch(cause))),
                );
                if (sessions === 0) {
                  requestShutdown('last-session-closed');
                }
              }),
            );
            yield* Hook.emit(WorkerEvents.SessionOpened, {
              clientId,
              isOwner,
              systemProtocol,
              scope: yield* Effect.scope,
            }).pipe(provideHooks);
            if (isOwner) {
              markMilestone('worker.session-ready');
            }
          }),
        };
      }),
  });
