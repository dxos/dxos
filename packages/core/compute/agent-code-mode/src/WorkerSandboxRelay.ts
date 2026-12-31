//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as BrowserWorker from '@effect/platform-browser/BrowserWorker';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as RpcClient from 'effect/rpc/RpcClient';

import { Rpc } from '@dxos/client-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as Sandbox from './Sandbox.ts';
import * as WorkerdBridge from './WorkerdBridge.ts';
import * as WorkerSandbox from './WorkerSandbox.ts';
import { SandboxHostRpcs, type SandboxInit, SandboxRpcs } from './WorkerSandboxProtocol.ts';

/** The channel to the worker's host, as `WorkerSandboxWorkerd.Entrypoint.run` is handed it. */
export type HostChannel = {
  readonly post: WorkerdBridge.Send;
  readonly attach: (deliver: WorkerdBridge.Send) => Promise<void>;
};

export type ServeOptions = {
  /** What the host asked the worker to run; the feeds it may reach are this side's to say. */
  readonly init: SandboxInit;
  /** Starts the worker here, as `WorkerSandboxWorkerd.spawn` does. */
  readonly spawn: (entry: URL | undefined, init: SandboxInit) => Promise<WorkerSandbox.WorkerHandle>;
  /** What the worker's ECHO client is served here, so its queries and writes cost no call to the host. */
  readonly echo: WorkerSandbox.EchoAccess;
  /** Where every other call the worker makes is answered: the host that spawned it with `WorkerSandboxWorkerd.remote`. */
  readonly host: HostChannel;
};

/**
 * Serves a worker for a host elsewhere: its ECHO client here, and `SandboxHostRpcs` relayed to the host, which owns
 * the turn the code belongs to. Settles when the host lets the worker go, and fails when the worker stops first.
 */
export const serve = ({ init, spawn, echo, host }: ServeOptions): Promise<void> =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      let released: () => void = () => {};
      const done = new Promise<void>((resolve) => {
        released = resolve;
      });
      const handle = yield* Effect.promise(() => spawn(undefined, { ...init, feeds: echo.FeedService !== undefined }));
      yield* Effect.addFinalizer(() => Effect.sync(handle.terminate));
      const hostPort = new WorkerdBridge.Port(host.post);
      // The host's `attach` resolves when it lets the worker go.
      void host.attach(async (batch) => hostPort.receive(batch)).then(() => released());
      yield* Effect.addFinalizer(() => Effect.sync(() => hostPort.close()));

      const protocol = yield* Layer.build(
        RpcClient.layerProtocolWorker({ size: 1, concurrency: Number.MAX_SAFE_INTEGER }).pipe(
          Layer.provide(BrowserWorker.layer(() => hostPort)),
        ),
      );
      const client = yield* RpcClient.make(SandboxHostRpcs, { disableTracing: true }).pipe(Effect.provide(protocol));
      const relayed = SandboxHostRpcs.toLayer({
        'Sandbox.print': (payload) => Effect.orDie(client['Sandbox.print'](payload)),
        'Sandbox.attach': (payload) => Effect.orDie(client['Sandbox.attach'](payload)),
        'Sandbox.invokeOperation': (payload) => Effect.orDie(client['Sandbox.invokeOperation'](payload)),
        'Sandbox.invokeDefinition': (payload) => Effect.orDie(client['Sandbox.invokeDefinition'](payload)),
        'Sandbox.complete': (payload) => Effect.orDie(client['Sandbox.complete'](payload)),
        'Sandbox.workingSetGet': (payload) => Effect.orDie(client['Sandbox.workingSetGet'](payload)),
        'Sandbox.workingSetPut': (payload) => Effect.orDie(client['Sandbox.workingSetPut'](payload)),
        'Sandbox.lookupOperation': (payload) => Effect.orDie(client['Sandbox.lookupOperation'](payload)),
        'Sandbox.resolveType': (payload) => Effect.orDie(client['Sandbox.resolveType'](payload)),
        'Registry.list': (payload) => Effect.orDie(client['Registry.list'](payload)),
        'Sandbox.enabledSkills': (payload) => Effect.orDie(client['Sandbox.enabledSkills'](payload)),
        'Sandbox.services': (payload) => Effect.orDie(client['Sandbox.services'](payload)),
        'Sandbox.search': (payload) => Effect.orDie(client['Sandbox.search'](payload)),
        'Sandbox.serviceCall': (payload) => Effect.orDie(client['Sandbox.serviceCall'](payload)),
      });
      const server = Rpc.serve(
        handle.port,
        SandboxRpcs,
        Layer.merge(WorkerSandbox.servedEcho(handle, echo), relayed),
        WorkerSandbox.SERVE_OPTIONS,
      );
      yield* Effect.addFinalizer(() => Effect.promise(() => server.close()));
      yield* Effect.promise(() => server.open());
      return yield* Effect.raceFirst(
        Effect.promise(() => done),
        Effect.promise(() => handle.stopped).pipe(
          Effect.flatMap((reason) =>
            Effect.fail(
              new Sandbox.EvaluationError({
                message: `The worker stopped without reporting a result${reason ? `: ${reason}` : ''}.`,
              }),
            ),
          ),
        ),
      );
    }).pipe(Effect.scoped),
  );
