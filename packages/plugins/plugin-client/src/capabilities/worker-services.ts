//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as RpcClient from 'effect/rpc/RpcClient';
import * as Scope from 'effect/Scope';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as WorkerCapabilities from '@dxos/app-framework/WorkerCapabilities';
import * as WorkerEvents from '@dxos/app-framework/WorkerEvents';
import { makeRtcServiceClientOverProtocol } from '@dxos/client-protocol';
import { Events, ServiceStack, SqliteStorage, WorkerRuntime } from '@dxos/client-services';
import * as Service from '@dxos/compute/Service';
import { Config, ConfigService } from '@dxos/config';
import * as Hook from '@dxos/effect/Hook';
import { log } from '@dxos/log';
import { RtcTransportProxyFactory } from '@dxos/network-manager';
import { layerMemory } from '@dxos/sql-sqlite/Platform';

// Hosts the client services in the worker: contributes their layer specs (over the worker's router,
// so every tab reaches them) and drives the stack through the worker's hooks — open on `StackReady`,
// WebRTC through the tab that owns the worker, and the reset chain.
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const host = yield* WorkerCapabilities.Host;
    const config = new Config(host.config);
    const scope = yield* Effect.scope;

    // A profile that must not persist (a webview whose OPFS cannot hand out sync handles) keeps
    // the database in memory; otherwise an unusable OPFS is reported now rather than per open.
    const persistent = config.get('runtime.client.storage.persistent') !== false;
    if (persistent) {
      yield* WorkerRuntime.probeOpfs;
    } else {
      log.warn('client services database is in memory: nothing survives a reload');
    }
    const sqlite = WorkerRuntime.layerSqlite(persistent ? undefined : layerMemory);
    const transportFactory = new RtcTransportProxyFactory();
    const tags = WorkerRuntime.signalMetadataTags(config);
    const routeRtcThroughTab = Effect.fnUntraced(function* (systemProtocol: RpcClient.Protocol['Service']) {
      log('client services: routing webrtc through the owning tab');
      transportFactory.setRtcService(yield* makeRtcServiceClientOverProtocol(systemProtocol));
      yield* Effect.addFinalizer(() => Effect.sync(() => transportFactory.setRtcService(undefined)));
    });

    // Index migrations run while the stack opens; until it is ready the tab has no session to hear them on.
    let stackOpened = false;
    yield* Effect.all([
      Hook.on(Events.IndexStatus, (status) =>
        Effect.sync(() => {
          if (!stackOpened) {
            host.reportStatus(status);
          }
        }),
      ),
      Hook.on(WorkerEvents.StackReady, ({ stack }) =>
        WorkerRuntime.openStack(stack, tags).pipe(
          Scope.provide(scope),
          Effect.tap(() =>
            Effect.sync(() => {
              stackOpened = true;
            }),
          ),
        ),
      ),
      // The owning tab carries the worker's WebRTC: only a browser tab can hold peer connections.
      Hook.on(WorkerEvents.SessionOpened, ({ isOwner, systemProtocol, scope: sessionScope }) =>
        isOwner ? routeRtcThroughTab(systemProtocol).pipe(Scope.provide(sessionScope)) : Effect.void,
      ),
      Hook.on(Events.Closing, () => host.closeStack),
      // Over a SQLite layer of its own, since the stack's is gone by the time a reset gets here.
      Hook.on(Events.WipingStorage, () => SqliteStorage.wipeSqliteStorage.pipe(Effect.provide(sqlite), Effect.orDie)),
      Hook.on(Events.Reset, () => host.requestShutdown('reset')),
      // The tabs hold every change this process has not saved, and reconnect to a replacement with them.
      Hook.on(Events.StorageStuck, () => host.requestShutdown('storage-stuck')),
    ]).pipe(Effect.provideService(Hook.Controller, host.hooks));

    return Capability.contributeAll(Capabilities.ServiceProvider, [
      Service.provide(ConfigService, {
        lifecycle: 'application',
        requires: [],
        make: () => Layer.succeed(ConfigService, config),
      }),
      ...WorkerRuntime.sqliteProviders(sqlite),
      ...ServiceStack.clientServiceSpecsFromConfig(config, {
        ...WorkerRuntime.workerStackOptions({ config, transportFactory, isNativeApp: host.isNativeApp }),
        // The services register on the worker's router, which every tab session is attached to.
        externalRouter: true,
      }),
    ]);
  }),
);
