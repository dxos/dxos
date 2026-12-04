//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Progress from '@dxos/app-toolkit/Progress';
import { RemoteProcessManager } from '@dxos/compute-runtime';
import * as Trace from '@dxos/compute/Trace';
import { log } from '@dxos/log';

/**
 * Projects remote (edge-runtime) `status.update` trace events into the {@link AppCapabilities.ProgressRegistry}
 * (DX-1125). Subscribes to the aggregate {@link Process.Manager.subscribeToTraceMessages}, whose remote
 * source is the swarm-backed monitor contributed by `remote-trace-monitor`.
 *
 * Only edge-runtime messages are projected here: local progress already flows through the
 * `plugin-progress` trace sink, and both write the same progress keys — projecting local messages
 * twice would let two writers clobber each other's registry handles.
 *
 * Cancel on this path always routes to {@link RemoteProcessManager} (edge) — local terminate is
 * handled by the `plugin-progress` sink, which never sees these messages.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilityManager = yield* Capability.Service;

    const monitor = yield* Capabilities.ProcessManager;
    const processManagerRuntime = yield* Capabilities.ProcessManagerRuntime;
    const resolver = yield* Capabilities.ServiceBroker;

    // Edge-only cancel. Soft-fails (the meter has already cleared locally), but never silently: an
    // unresolvable manager or a rejected request means the run may still be going on the edge.
    const cancelRemote = (space: string, trigger: string, pid?: string) =>
      Effect.runFork(
        resolver.resolve(RemoteProcessManager.Service, {}).pipe(
          Effect.flatMap((manager) => manager.cancel?.({ space, trigger, pid }) ?? Effect.void),
          Effect.scoped,
          Effect.catchCause((cause) =>
            Effect.sync(() => log.warn('edge progress cancel failed', { space, trigger, pid, cause })),
          ),
        ),
      );

    // Resolved per message, never up front: an activation-time existence check races the registry's
    // own activation, and losing it would leave the subscription permanently unstarted.
    const progressSink = Progress.makeTraceSink(() => capabilityManager.getAll(AppCapabilities.ProgressRegistry)[0], {
      // An edge run is a chain of bounded invocations, each with a fresh pid, so a pid tombstone
      // would only mask one chain link and the next would resurrect the meter — suppress the key
      // until the run's terminal status, matching the local (single-pid) cancel behaviour.
      cancelScope: 'run',
      cancelProcess: (target: Progress.CancelTarget) => {
        const triggerId = Progress.resolveTriggerId(target);
        if (target.space && triggerId) {
          cancelRemote(target.space, triggerId, target.pid);
        } else {
          // Never drop a user's cancel silently — an unresolvable target means the trace meta lost
          // its addressing (e.g. the swarm wire codec), which must surface in the log.
          log.warn('edge progress cancel dropped: unresolvable target', {
            space: target.space,
            trigger: target.trigger?.uri.toString(),
            pid: target.pid,
          });
        }
      },
    });

    // TODO(mykola): EDGE progress reaches this client only as swarm broadcasts, which are best effort:
    //  the swarm keeps a message for 30 s, a socket can close mid-send, and this subscription is
    //  restarted after a failure but not if its stream ends. A run's `progress.complete` can be lost after the run finished,
    //  leaving its meter to the sink's stall timeout ("Stopped reporting"), and a pending meter no update
    //  reached fails with `PENDING_SYNC_TIMEOUT_ERROR` (plugin-connector). Meters still treat the terminal
    //  as reliable so we see how often that happens when deployed; end them from a reliable signal (e.g.
    //  the trace feed's `operation.end`) instead.
    // TODO(mykola): Possible bug source. Use `Effect.forkDetach`.
    const fiber = processManagerRuntime.runFork(
      monitor.subscribeToTraceMessages({ type: Trace.StatusUpdate.key }).pipe(
        Stream.runForEach((message) =>
          Effect.sync(() => {
            const runtimeName = message.meta.runtimeName;
            if (runtimeName && Trace.isEdgeRuntime(runtimeName)) {
              progressSink.write(message);
            }
          }),
        ),
      ),
    );

    yield* Effect.addFinalizer(() => Fiber.interrupt(fiber));
    return [];
  }),
);
