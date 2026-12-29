//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Layer from 'effect/Layer';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as RpcServer from 'effect/rpc/RpcServer';
import type * as SqlClient from 'effect/sql/SqlClient';

import { WorkerRuntime } from '@dxos/client-services';
import { LayerStack } from '@dxos/compute-runtime';
import { Config } from '@dxos/config';
import { log } from '@dxos/log';
import type * as SqlExport from '@dxos/sql-sqlite/SqlExport';
import { TRACE_PROCESSOR } from '@dxos/tracing';
import { markMilestone } from '@dxos/util';
import * as Worker from '@dxos/worker-framework/Worker';

import { STORAGE_LOCK_KEY } from '../../lock-key.ts';

export type RunDedicatedWorkerOptions = {
  /** Called with the worker config before the runtime starts. Use to e.g. initialize observability in the worker. */
  onBeforeStart?: (config: Config) => Promise<void>;
  /** Runs once the runtime has started, with the effect context of the stack it serves. */
  onStart?: (stack: LayerStack.LayerStack) => Promise<void>;
  /** Storage for the runtime; OPFS-backed SQLite by default. */
  sqliteLayer?: Layer.Layer<SqlClient.SqlClient | SqlExport.SqlExport, unknown>;
  /** Whether the app is a native one, which the worker cannot tell: Tauri's globals do not reach it. */
  isNativeApp?: boolean;
};

/** Runs the dedicated worker loop. Exported so apps can use a custom worker entrypoint and inject setup (e.g. observability). */
export const runDedicatedWorker = (options: RunDedicatedWorkerOptions = {}): void => {
  Worker.run({
    storageLockKey: STORAGE_LOCK_KEY,
    createRuntime: ({ config: configValues, requestShutdown, reportStatus }) =>
      Effect.gen(function* () {
        markMilestone('worker.started');
        // Devtools addresses this worker's diagnostics (e.g. echo-stats) by tag.
        TRACE_PROCESSOR.setInstanceTag('dedicated-worker');
        const config = new Config(configValues ?? {});
        if (!options.sqliteLayer) {
          log('dedicated-worker: probing OPFS');
          yield* WorkerRuntime.probeOpfs;
        }

        if (options.onBeforeStart) {
          log('dedicated-worker: running onBeforeStart');
          yield* Effect.promise(() => options.onBeforeStart!(config));
          log('dedicated-worker: onBeforeStart complete');
        }

        log('dedicated-worker: starting WorkerRuntime');
        const runtime = yield* WorkerRuntime.makeWorkerRuntime({
          configProvider: Effect.succeed(config),
          requestShutdown: (reason) =>
            Effect.sync(() => {
              log('dedicated-worker: WorkerRuntime requested shutdown', { reason });
              requestShutdown(reason);
            }),
          automaticallyConnectWebrtc: false,
          sqliteLayer: options.sqliteLayer,
          isNativeApp: options.isNativeApp,
          onIndexStatus: reportStatus,
        });
        log('dedicated-worker: WorkerRuntime started');
        markMilestone('worker.services-ready');
        if (options.onStart) {
          yield* Effect.promise(() => options.onStart!(runtime.stack()));
        }

        return {
          // The framework hands the session its protocol layers via effect context and owns its
          // lifetime: the session scope closes when the tab goes away.
          createSession: ({ clientId, isOwner }) =>
            Effect.gen(function* () {
              const appProtocol = yield* RpcServer.Protocol;
              const systemProtocol = yield* RpcClient.Protocol;
              const session = yield* runtime.createSession({ appProtocol, systemProtocol });
              if (isOwner) {
                performance.mark('dedicated-worker:session-ready');
                markMilestone('worker.session-ready');
                log('dedicated-worker: connecting webrtc bridge to owning client', { clientId });
                yield* runtime.connectWebrtc(session);
              }
            }),
        };
      }),
  });
};
