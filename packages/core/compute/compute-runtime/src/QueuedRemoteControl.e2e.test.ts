//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { SpaceId } from '@dxos/keys';

import { ProcessNotFoundError } from './errors.ts';
import * as ProcessManager from './ProcessManager.ts';
import * as QueuedRemoteControl from './QueuedRemoteControl.ts';
import * as RemoteProcessHandle from './RemoteProcessHandle.ts';
import * as RemoteProcessManager from './RemoteProcessManager.ts';
import { LocalRemoteHost } from './testing/index.ts';
import * as Verifier from './Verifier.ts';

/**
 * End-to-end test of the queued remote control, with a SECOND local process manager standing in for
 * the remote runtime and a cuttable channel between the two.
 *
 * Each test asserts on what the host ended up with — which processes exist there, which inputs it
 * applied and how many times — rather than on calls into a mock, which is the only way the
 * at-least-once queue plus at-most-once host can be shown to compose into exactly-once.
 */
describe('queued remote control (e2e against a local host)', () => {
  it.live(
    'a spawn issued while the channel is cut appears as STARTING and reaches the host on resume',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, name: 'queued' });
          expect(snapshot.state).toEqual(Process.State.STARTING);
          // Reads fall back to the local view, so the process is visible before the host knows of it.
          expect((yield* client.list({ spaceId: SPACE })).map((info) => info.state)).toEqual([Process.State.STARTING]);
          expect(yield* host.list({ spaceId: SPACE })).toEqual([]);

          yield* link.resume;
          yield* client.connected;
          yield* client.drained;

          const hosted = yield* host.list({ spaceId: SPACE });
          expect(hosted.length).toEqual(1);
          expect(hosted[0].key).toEqual(EchoProcess.key);
          // The client's own read now reports the host's state, through the local->host pid alias.
          expect((yield* client.status({ spaceId: SPACE, pid: snapshot.pid })).state).toEqual(Process.State.IDLE);
        }),
      );
    }),
  );

  it.live(
    'a process whose spawn was never delivered is still queryable, as STARTING',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, name: 'undelivered' });

          // Every read a caller can make must answer for a process the host has never heard of —
          // the host would 404 the pid, and a client that surfaced that would lose the process the
          // user just spawned.
          const status = yield* client.status({ spaceId: SPACE, pid });
          expect(status.state).toEqual(Process.State.STARTING);
          expect(status.key).toEqual(EchoProcess.key);
          expect(status.params.name).toEqual('undelivered');

          const listed = yield* client.list({ spaceId: SPACE });
          expect(listed.map((info) => [info.pid, info.state])).toEqual([[pid, Process.State.STARTING]]);
          // Filters apply to the local view as they do to the host's.
          expect(yield* client.list({ spaceId: SPACE, state: Process.State.IDLE })).toEqual([]);
          expect((yield* client.list({ spaceId: SPACE, key: EchoProcess.key })).length).toEqual(1);

          // No host process means no events, but the page still carries the state at read time.
          const page = yield* client.readEvents({ spaceId: SPACE, pid, cursor: 0 });
          expect(page.events).toEqual([]);
          expect(page.snapshot.state).toEqual(Process.State.STARTING);

          // And none of that reached the host, which is what "never delivered" means.
          expect(yield* host.list({ spaceId: SPACE })).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'inputs submitted while cut are buffered and applied in order once the host is reachable',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'one' });
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'two' });
          expect((yield* client.pending).map((command) => command.payload._tag)).toEqual([
            'spawn',
            'submitInput',
            'submitInput',
          ]);
          expect(yield* host.applied).toEqual([]);

          yield* link.resume;
          yield* client.connected;
          yield* client.drained;

          expect((yield* host.applied).map((entry) => entry.input)).toEqual(['one', 'two']);
        }),
      );
    }),
  );

  it.live(
    'a process with an undelivered input reads as RUNNING, not the IDLE the host last reported',
    Effect.fn(function* ({ expect }) {
      // The host answers an input only once the turn it starts has settled (EDGE's process object does),
      // so a command stays queued for the whole turn; held here to observe that window.
      const release = yield* Deferred.make<void>();
      const holdInputs = (control: RemoteProcessManager.Control): RemoteProcessManager.Control => ({
        ...control,
        submitInput: (target) => Deferred.await(release).pipe(Effect.andThen(control.submitInput(target))),
      });
      yield* withHarness(
        ({ client }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* client.drained;
            expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.IDLE);

            // A caller waiting for the turn to settle polls `status`: answered IDLE here, it would return
            // before the input it just submitted had even reached the host.
            yield* client.submitInput({ spaceId: SPACE, pid, input: 'one' });
            expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.RUNNING);
            expect((yield* client.list({ spaceId: SPACE })).map((info) => info.state)).toEqual([Process.State.RUNNING]);

            yield* Deferred.succeed(release, undefined);
            yield* client.drained;
            expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.IDLE);
          }),
        { wrap: holdInputs },
      );
    }),
  );

  it.live(
    'a terminate is TERMINATING at once and drops the queued inputs behind it',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          // Spawned and delivered first, so there is a real host process to terminate.
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
          yield* client.drained;

          yield* link.cut;
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'never-applied' });
          yield* client.terminate({ spaceId: SPACE, pid: snapshot.pid });
          expect((yield* client.status({ spaceId: SPACE, pid: snapshot.pid })).state).toEqual(
            Process.State.TERMINATING,
          );

          yield* link.resume;
          yield* client.connected;
          yield* client.drained;

          const hosted = yield* host.list({ spaceId: SPACE });
          expect(hosted[0].state).toEqual(Process.State.TERMINATED);
          // The queued input was delivered before the terminate (order is preserved), but nothing is
          // left queued for a process that no longer exists.
          expect(yield* client.pending).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'terminating a process whose spawn never left the client drops the whole group',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'abandoned' });
          yield* client.terminate({ spaceId: SPACE, pid: snapshot.pid });

          // Nothing to terminate on the host, so nothing should ever be sent there, and the process is no longer listed.
          expect(yield* client.pending).toEqual([]);
          expect(yield* client.list({ spaceId: SPACE })).toEqual([]);

          yield* link.resume;
          yield* client.connected;
          yield* client.drained;
          expect(yield* host.list({ spaceId: SPACE })).toEqual([]);
          expect(yield* host.applied).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'a handle terminated before its spawn is delivered ends without asking the host about it',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const info = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
          const handle = yield* RemoteProcessHandle.RemoteProcessHandle.make({
            info,
            control: client,
            spaceId: SPACE,
            registry: Registry.make(),
          });

          // The host never had this process, so reading it back fails; that must not fail the terminate.
          yield* handle.terminate();
          expect(handle.status.state).toEqual(Process.State.TERMINATED);
          expect(yield* client.pending).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'a process terminated before its spawn is delivered is read without asking the host about it',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, link }) =>
        Effect.gen(function* () {
          const registry = yield* Registry.AtomRegistry;
          const { spawn } = RemoteProcessManager.makeControlVerbs(client, registry, tree(registry));
          yield* link.cut;
          const handle = yield* spawn({ spaceId: SPACE, key: EchoProcess.key, definition: EchoProcess });
          // The host dies on a pid it was never given, as EDGE refuses one with a 403 or a 404.
          yield* link.resume;
          yield* handle.terminate();

          expect((yield* client.status({ spaceId: SPACE, pid: handle.pid })).state).toEqual(Process.State.TERMINATED);
          expect(yield* Stream.runCollect(handle.subscribeOutputs())).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'terminating a process while the host is taking its spawn terminates what the host started',
    Effect.fn(function* ({ expect }) {
      const taking = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      yield* withHarness(
        ({ client, host }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* Deferred.await(taking);
            yield* client.terminate({ spaceId: SPACE, pid });
            expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.TERMINATED);

            yield* Deferred.succeed(release, undefined);
            yield* waitUntil(
              Effect.map(host.list({ spaceId: SPACE }), (hosted) =>
                hosted.some((info) => info.state === Process.State.TERMINATED),
              ),
            );
            yield* client.drained;
            expect((yield* host.list({ spaceId: SPACE })).length).toEqual(1);
          }),
        {
          wrap: (control) => ({
            ...control,
            spawn: (request) =>
              Deferred.succeed(taking, undefined).pipe(
                Effect.andThen(Deferred.await(release)),
                Effect.andThen(control.spawn(request)),
              ),
          }),
        },
      );
    }),
  );

  it.live(
    'terminating a process whose spawn answer is then lost still terminates what the host started',
    Effect.fn(function* ({ expect }) {
      const taken = yield* Deferred.make<void>();
      const lose = yield* Deferred.make<void>();
      let lost = false;
      yield* withHarness(
        ({ client, host }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* client.submitInput({ spaceId: SPACE, pid, input: 'abandoned' });
            yield* Deferred.await(taken);
            yield* client.terminate({ spaceId: SPACE, pid });
            yield* Deferred.succeed(lose, undefined);
            yield* waitUntil(Effect.map(client.pending, ([spawn]) => spawn === undefined || spawn.attempts > 0));

            // Terminating again while the spawn waits for its retry must not drop it.
            yield* client.terminate({ spaceId: SPACE, pid });
            yield* client.connected;
            yield* client.drained;
            const hosted = yield* host.list({ spaceId: SPACE });
            expect(hosted.map(({ state }) => state)).toEqual([Process.State.TERMINATED]);
            expect(yield* host.applied).toEqual([]);
            expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.TERMINATED);
          }),
        {
          wrap: (control) => ({
            ...control,
            spawn: (request) =>
              control.spawn(request).pipe(
                Effect.tap(() =>
                  lost
                    ? Effect.void
                    : Effect.gen(function* () {
                        lost = true;
                        yield* Deferred.succeed(taken, undefined);
                        yield* Deferred.await(lose);
                        return yield* Effect.die(new Error('answer lost'));
                      }),
                ),
              ),
          }),
        },
      );
    }),
  );

  it.live(
    'terminating a process while the host is taking its spawn holds however many others are withdrawn meanwhile',
    Effect.fn(function* ({ expect }) {
      const taking = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      yield* withHarness(
        ({ client, host }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* Deferred.await(taking);
            yield* client.terminate({ spaceId: SPACE, pid });
            for (let index = 0; index < 64; index++) {
              const other = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
              yield* client.terminate({ spaceId: SPACE, pid: other.pid });
            }

            yield* Deferred.succeed(release, undefined);
            yield* client.drained;
            const hosted = yield* host.list({ spaceId: SPACE });
            expect(hosted.map(({ state }) => state)).toEqual([Process.State.TERMINATED]);
          }),
        {
          wrap: (control) => ({
            ...control,
            spawn: (request) =>
              Deferred.succeed(taking, undefined).pipe(
                Effect.andThen(Deferred.await(release)),
                Effect.andThen(control.spawn(request)),
              ),
          }),
        },
      );
    }),
  );

  it.live(
    'a terminate that could not drop the queued spawn drops it when repeated',
    Effect.fn(function* ({ expect }) {
      let writable = true;
      yield* withHarness(
        ({ client, host, link }) =>
          Effect.gen(function* () {
            yield* link.cut;
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            // The flusher has made its attempt and sleeps, so only the terminate writes while the store is down.
            yield* waitUntil(Effect.map(client.pending, ([spawn]) => spawn.attempts > 0));

            writable = false;
            expect(Exit.isFailure(yield* Effect.exit(client.terminate({ spaceId: SPACE, pid })))).toBe(true);
            writable = true;
            yield* client.terminate({ spaceId: SPACE, pid });
            expect(yield* client.pending).toEqual([]);

            yield* link.resume;
            yield* client.connected;
            yield* client.drained;
            expect(yield* host.list({ spaceId: SPACE })).toEqual([]);
          }),
        {
          wrapStore: (store) => ({
            ...store,
            set: (key, value) => (writable ? store.set(key, value) : Effect.die(new Error('disk full'))),
          }),
        },
      );
    }),
  );

  it.live(
    'a terminate queued just after the queue was read for the retry still terminates what the host started',
    Effect.fn(function* ({ expect }) {
      const taken = yield* Deferred.make<void>();
      const lose = yield* Deferred.make<void>();
      const failed = yield* Deferred.make<void>();
      const writing = yield* Deferred.make<void>();
      const write = yield* Deferred.make<void>();
      const stale = yield* Deferred.make<void>();
      const resume = yield* Deferred.make<void>();
      let flusher: number | undefined;
      let holdWrite = false;
      let holdRead = false;
      yield* withHarness(
        ({ client, host }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* Deferred.await(taken);
            // The terminate finds the spawn on its way; its first write waits until that delivery has failed.
            holdWrite = true;
            const terminating = yield* Effect.forkChild(client.terminate({ spaceId: SPACE, pid }));
            yield* Deferred.await(writing);
            yield* Deferred.succeed(lose, undefined);
            yield* Deferred.await(failed);
            yield* Deferred.succeed(write, undefined);
            // The flusher has read the queue without the terminate, and acts on it only once the terminate is done.
            yield* Deferred.await(stale);
            yield* Fiber.join(terminating);
            yield* Deferred.succeed(resume, undefined);

            yield* client.connected;
            yield* client.drained;
            const hosted = yield* host.list({ spaceId: SPACE });
            expect(hosted.map(({ state }) => state)).toEqual([Process.State.TERMINATED]);
          }),
        {
          wrap: (control) => ({
            ...control,
            spawn: (request) =>
              control.spawn(request).pipe(
                Effect.tap(() =>
                  flusher !== undefined
                    ? Effect.void
                    : Effect.gen(function* () {
                        flusher = yield* Effect.fiberId;
                        yield* Deferred.succeed(taken, undefined);
                        yield* Deferred.await(lose);
                        yield* Deferred.succeed(failed, undefined);
                        return yield* Effect.die(new Error('answer lost'));
                      }),
                ),
              ),
          }),
          wrapStore: (store) => ({
            ...store,
            set: (key, value) =>
              Effect.gen(function* () {
                if (holdWrite) {
                  holdWrite = false;
                  yield* Deferred.succeed(writing, undefined);
                  yield* Deferred.await(write);
                }
                if (holdRead) {
                  // The terminate is written only after the flusher has read the queue without it.
                  yield* Deferred.await(stale);
                }
                yield* store.set(key, value);
                holdRead ||=
                  !Deferred.isDoneUnsafe(stale) && typeof value === 'string' && value.includes('"attempts":1');
              }),
            get: (key) =>
              Effect.gen(function* () {
                const value = yield* store.get(key);
                if (holdRead && (yield* Effect.fiberId) === flusher) {
                  holdRead = false;
                  yield* Deferred.succeed(stale, undefined);
                  yield* Deferred.await(resume);
                }
                return value;
              }),
          }),
        },
      );
    }),
  );

  it.live(
    'a process whose delivery keeps failing does not hold up another process, and keeps its own commands',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(
        ({ client, host }) =>
          Effect.gen(function* () {
            // Every delivery for it fails the way an outage does, which must not become head-of-line.
            const doomed = yield* client.spawn({ spaceId: SPACE, key: UNREACHABLE_KEY, name: 'doomed' });
            // Queued BEHIND it, for a different process.
            yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, name: 'other' });

            // Ordering is per process, so the second spawn overtakes the first rather than waiting
            // on it — which under a single global order it never could.
            yield* waitUntil(
              Effect.map(host.list({ spaceId: SPACE }), (hosted) =>
                hosted.some((info) => info.params.name === 'other'),
              ),
            );

            // The doomed process keeps its command rather than having it discarded, and keeps
            // reporting the only state the client can honestly claim for it.
            expect((yield* client.pending).map((command) => command.localPid)).toEqual([doomed.pid]);
            expect((yield* client.status({ spaceId: SPACE, pid: doomed.pid })).state).toEqual(Process.State.STARTING);

            // And terminating it is what actually releases the queue, since only the caller knows
            // the process is not wanted any more.
            yield* client.terminate({ spaceId: SPACE, pid: doomed.pid });
            expect(yield* client.pending).toEqual([]);
            // The other process is untouched by any of this — it is on the host and stays there.
            expect((yield* client.list({ spaceId: SPACE })).map((info) => info.params.name)).toEqual(['other']);
          }),
        {
          // Fast backoff so the losing process cycles quickly; nothing here depends on its timing.
          backoff: { initial: Duration.millis(1), max: Duration.millis(5) },
          wrap: (control) => ({
            ...control,
            spawn: (request) =>
              request.key === UNREACHABLE_KEY ? Effect.die(new Error('host unavailable')) : control.spawn(request),
          }),
        },
      );
    }),
  );

  it.live(
    'a delivery whose acknowledgement is lost is retried without being applied twice',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
          yield* client.drained;

          // The host applies the input, then the channel dies before the client hears back.
          yield* link.dropAcks(true);
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'once' });
          yield* waitUntil(host.applied.pipe(Effect.map((applied) => applied.length === 1)));

          yield* link.dropAcks(false);
          // The host answers once the turn settles, so a single `connected` can land before the
          // flusher starts the backoff it should cut; signal until the redelivery drains the queue.
          yield* waitUntil(
            client.connected.pipe(
              Effect.andThen(client.pending),
              Effect.map((pending) => pending.length === 0),
            ),
          );

          // Redelivered under the same idempotency key, so the host recognised and ignored it.
          expect((yield* host.applied).map((entry) => entry.input)).toEqual(['once']);
          expect(yield* host.duplicates).toBeGreaterThan(0);
        }),
      );
    }),
  );

  it.live(
    'a spawn re-issued under the same idempotency key resolves to the process already queued',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const first = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, idempotencyKey: 'agent-1' });
          const second = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, idempotencyKey: 'agent-1' });
          expect(second.pid).toEqual(first.pid);
          expect((yield* client.pending).length).toEqual(1);

          yield* link.resume;
          yield* client.connected;
          yield* client.drained;
          expect((yield* host.list({ spaceId: SPACE })).length).toEqual(1);
        }),
      );
    }),
  );

  it.live(
    'a queue persisted before a reload is delivered by the client that comes back',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host, link, clientStore, reload }) =>
        Effect.gen(function* () {
          yield* link.cut;
          const snapshot = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key, idempotencyKey: 'agent-1' });
          yield* client.submitInput({ spaceId: SPACE, pid: snapshot.pid, input: 'survives' });

          // A second client over the same store and the same host: the reload.
          const reloaded = yield* reload(clientStore);
          // The command log came back with the process still STARTING.
          expect((yield* reloaded.pending).map((command) => command.payload._tag)).toEqual(['spawn', 'submitInput']);
          expect((yield* reloaded.status({ spaceId: SPACE, pid: snapshot.pid })).state).toEqual(Process.State.STARTING);

          yield* link.resume;
          yield* reloaded.connected;
          yield* reloaded.drained;
          expect((yield* host.applied).map((entry) => entry.input)).toEqual(['survives']);
        }),
      );
    }),
  );

  it.live(
    'a failing delivery is retried on a backoff without the connection signal',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(
        ({ client, host, link }) =>
          Effect.gen(function* () {
            yield* link.cut;
            yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* waitUntil(link.refusals.pipe(Effect.map((count) => count >= 2)));

            yield* link.resume;
            yield* client.drained;
            expect((yield* host.list({ spaceId: SPACE })).length).toEqual(1);
          }),
        // Short backoff: nothing here signals `connected`, so only the retry timer can make progress.
        { backoff: { initial: Duration.millis(5), max: Duration.millis(20) } },
      );
    }),
  );

  it.live(
    'a spawn the host rejects fails the process instead of retrying it forever',
    Effect.fn(function* ({ expect }) {
      yield* withHarness(({ client, host }) =>
        Effect.gen(function* () {
          const { pid } = yield* client.spawn({ spaceId: SPACE, key: 'test.not-hosted' });
          // Drains only because the refusal settled the spawn: a retried one would stay queued.
          yield* client.drained;
          expect((yield* client.status({ spaceId: SPACE, pid })).state).toEqual(Process.State.FAILED);

          // Every read reports the host's reason, which is what a caller waiting on the process surfaces.
          const status = yield* client.status({ spaceId: SPACE, pid });
          expect(status.error?.message).toContain("does not host process 'test.not-hosted'");
          const page = yield* client.readEvents({ spaceId: SPACE, pid, cursor: 0 });
          expect(page.snapshot.state).toEqual(Process.State.FAILED);

          // Nothing is left to retry, and an input for the failed process is refused rather than queued.
          expect(yield* client.pending).toEqual([]);
          const input = yield* client.submitInput({ spaceId: SPACE, pid, input: 'late' }).pipe(Effect.exit);
          expect(Exit.isFailure(input)).toEqual(true);
          expect(yield* client.pending).toEqual([]);
          expect(yield* host.list({ spaceId: SPACE })).toEqual([]);
        }),
      );
    }),
  );

  it.live(
    'a process the host loses fails in place, and its queued input is dropped rather than retried',
    Effect.fn(function* ({ expect }) {
      let lost = false;
      const gone = () => Effect.die(new ProcessNotFoundError({ message: 'the host state was wiped' }));
      const losing = (control: RemoteProcessManager.Control): RemoteProcessManager.Control => ({
        ...control,
        status: (request) => (lost ? gone() : control.status(request)),
        submitInput: (request) => (lost ? gone() : control.submitInput(request)),
        readEvents: (request) => (lost ? gone() : control.readEvents(request)),
      });
      yield* withHarness(
        ({ client }) =>
          Effect.gen(function* () {
            const { pid } = yield* client.spawn({ spaceId: SPACE, key: EchoProcess.key });
            yield* client.drained;
            expect((yield* client.status({ spaceId: SPACE, pid })).state).not.toEqual(Process.State.FAILED);

            lost = true;
            yield* client.submitInput({ spaceId: SPACE, pid, input: 'gone' });
            // Drains only because the loss settled the input: a retried one would stay queued.
            yield* client.drained;
            expect(yield* client.pending).toEqual([]);

            const status = yield* client.status({ spaceId: SPACE, pid });
            expect(status.state).toEqual(Process.State.FAILED);
            expect(status.error?.message).toContain('the host state was wiped');
            expect((yield* client.readEvents({ spaceId: SPACE, pid, cursor: 0 })).snapshot.state).toEqual(
              Process.State.FAILED,
            );
          }),
        { wrap: losing },
      );
    }),
  );

  it.live(
    'the client manager built over the queue spawns and streams through it',
    Effect.fn(function* ({ expect }) {
      // The whole client stack — `makeControlVerbs` + `RemoteProcessHandle` — over the queued control,
      // so the queue is exercised through the surface callers actually hold.
      yield* withHarness(({ client, host }) =>
        Effect.gen(function* () {
          const registry = yield* Registry.AtomRegistry;
          const { spawn } = RemoteProcessManager.makeControlVerbs(client, registry, tree(registry));

          const handle = yield* spawn({ spaceId: SPACE, key: EchoProcess.key, definition: EchoProcess });
          yield* client.drained;
          yield* handle.submitInput('hello');
          yield* client.drained;

          expect((yield* host.applied).map((entry) => entry.input)).toEqual(['hello']);
        }),
      );
    }),
  );
});

const SPACE = SpaceId.random();

/** A process key whose spawn the harness fails as an outage would, rather than as a refusal. */
const UNREACHABLE_KEY = 'test.unreachable';

/** Long enough that only `connected` can end it — which is what makes the signal the thing under test. */
const BACKOFF = { initial: Duration.seconds(30), max: Duration.seconds(30) };

/** Echoes each input back as an output; the only part of a definition the remote path uses. */
const EchoProcess = Operation.makeDurable({
  key: 'test.queued-echo',
  input: Schema.String,
  output: Schema.String,
  services: [],
}).pipe(
  Operation.withDurableHandler((ctx) =>
    Effect.succeed({
      onSpawn: () => Effect.void,
      onInput: (input: string) => Effect.sync(() => ctx.submitOutput(`echo:${input}`)),
      onAlarm: () => Effect.void,
      onChildEvent: () => Effect.void,
    }),
  ),
);

const tree = (registry: Registry.AtomRegistry) => {
  const atom = Atom.make<readonly Process.Process[]>([]);
  registry.mount(atom);
  return atom;
};

/** Polls a predicate; every wait in these tests is bounded by vitest's own timeout. */
const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>
  Effect.gen(function* () {
    while (!(yield* predicate)) {
      yield* Effect.sleep(Duration.millis(2));
    }
  });

/** Everything a test drives: the queued client, the host it pretends to reach, and the link between. */
interface Harness {
  readonly client: QueuedRemoteControl.Queued;
  readonly host: LocalRemoteHost.Host;
  readonly link: LocalRemoteHost.Link;
  /** The cuttable channel itself, for building a second client over the same link (the reload case). */
  readonly control: RemoteProcessManager.Control;
  /** The client's command store, so a reload can come back to the same queue. */
  readonly clientStore: KeyValueStore.KeyValueStore;
  /** Builds a further client over the same link and store; torn down with the harness. */
  readonly reload: (kvStore: KeyValueStore.KeyValueStore) => Effect.Effect<QueuedRemoteControl.Queued>;
}

/**
 * Runs `body` against a client + host + channel: two process managers in one process, the second
 * pretending to be the edge.
 *
 * Teardown is explicit and ordered — flushers first, then the host, then the layer's registry. A
 * flusher still retrying, or a host process still running, when the atom registry is disposed reports
 * as a failure in whichever test runs next.
 */
const withHarness = (
  body: (harness: Harness) => Effect.Effect<void, never, Registry.AtomRegistry | Scope.Scope>,
  options: {
    backoff?: QueuedRemoteControl.Backoff;
    /** Interposes on the channel between the client and the host. */
    wrap?: (control: RemoteProcessManager.Control) => RemoteProcessManager.Control;
    /** Interposes on the first client's store. */
    wrapStore?: (store: KeyValueStore.KeyValueStore) => KeyValueStore.KeyValueStore;
  } = {},
) =>
  Effect.gen(function* () {
    const registry = yield* Registry.AtomRegistry;
    const resolver = yield* ServiceBroker.ServiceBroker;
    const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
    const traceSink = yield* Trace.TraceSink;
    const kv = yield* KeyValueStore.KeyValueStore;

    // The "remote" runtime: an ordinary manager over its own store.
    const hostManager = new ProcessManager.Impl({
      verifier: Verifier.make(),
      registry,
      kvStore: KeyValueStore.prefix(kv, 'host/'),
      traceSink,
      serviceBroker: resolver,
      handlerSet,
      idGenerator: ProcessManager.UUIDProcessIdGenerator,
    });
    const host = yield* LocalRemoteHost.makeHost({ manager: hostManager, definitions: [EchoProcess] });
    const { control, link } = LocalRemoteHost.cuttable(host);

    // Clients live in a scope of their own so every flusher is stopped before the host is.
    const clients = yield* Scope.make();
    const makeClient = (kvStore: KeyValueStore.KeyValueStore) =>
      QueuedRemoteControl.make({
        control: options.wrap?.(control) ?? control,
        kvStore,
        backoff: options.backoff ?? BACKOFF,
      }).pipe(Effect.provideService(Scope.Scope, clients));

    const clientStore = KeyValueStore.prefix(kv, 'client/');
    const client = yield* makeClient(options.wrapStore?.(clientStore) ?? clientStore);

    return yield* body({ client, host, link, control, clientStore, reload: makeClient }).pipe(
      Effect.ensuring(Scope.close(clients, Exit.void).pipe(Effect.andThen(hostManager.shutdown()))),
    );
  }).pipe(Effect.provide(TestLayer));

const TestLayer = Layer.mergeAll(
  Layer.succeed(ServiceBroker.ServiceBroker, ServiceBroker.empty),
  KeyValueStore.layerMemory,
  OperationHandlerSet.provide(OperationHandlerSet.empty),
  Registry.layer,
  Trace.layerNoop,
);
