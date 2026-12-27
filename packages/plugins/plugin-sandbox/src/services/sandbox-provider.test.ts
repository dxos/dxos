//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import * as MachineService from '@dxos/compute/MachineService';
import { SpaceId } from '@dxos/keys';

import type * as SandboxBackend from '../types/SandboxBackend.ts';
import { makeSandboxProvider } from './sandbox-provider.ts';

const SPACE = SpaceId.random();

/** An EDGE backend whose jobs print a fixed output and exit 0. */
const fakeEdge = ({ failOutput = false }: { failOutput?: boolean } = {}) => {
  const calls: { started: SandboxBackend.JobRequest[]; terminated: string[]; from: unknown[] } = {
    started: [],
    terminated: [],
    from: [],
  };
  const job = (id: string): SandboxBackend.Job => ({
    id,
    output: (from) => {
      calls.from.push(from);
      if (failOutput) {
        return Stream.fail(new MachineService.MachineError({ message: 'output connection lost' }));
      }
      return Stream.make<SandboxBackend.JobEvent[]>(
        { type: 'stdout', data: 'hello ' },
        { type: 'stderr', data: 'warn' },
        { type: 'stdout', data: 'world' },
        { type: 'exit', exitCode: 0, success: true },
      );
    },
    stdin: () => Effect.void,
    state: () => Effect.succeed({ status: 'running' }),
    terminate: () =>
      Effect.sync(() => {
        calls.terminated.push(id);
        return { status: 'killed' };
      }),
  });
  const backend: SandboxBackend.Backend = {
    kind: 'edge',
    create: () => Effect.die('unused'),
    exec: () => Effect.die('unused'),
    readFileBytes: () => Effect.die('unused'),
    writeFile: () => Effect.die('unused'),
    listFiles: () => Effect.die('unused'),
    exposePort: () => Effect.die('unused'),
    startJob: (_spaceId, _sandboxId, request) =>
      Effect.sync(() => {
        calls.started.push(request);
        return job('job-1');
      }),
    job: (_spaceId, _sandboxId, id) => job(id),
  };
  const provider = makeSandboxProvider({
    remote: backend,
    local: Effect.fail(new MachineService.MachineError({ message: 'no local' })),
    preference: () => 'remote',
  });
  return { provider, calls };
};

const text = (stream: ReadableStream<Uint8Array>) => Effect.promise(() => new Response(stream).text());

describe('sandbox provider processes', () => {
  it.effect('spawns a job as a process with streamed output, quoting its arguments', () =>
    Effect.gen(function* () {
      const { provider, calls } = fakeEdge();
      const machine = yield* provider.get({ provider: 'sandbox', spaceId: SPACE, id: 'sandbox' });
      const result = yield* Effect.scoped(
        Effect.gen(function* () {
          const process = yield* machine.spawn({ command: 'echo', args: ["it's", 'fine'] });
          const [stdout, stderr, code] = yield* Effect.all(
            [text(process.stdout), text(process.stderr), process.exited],
            {
              concurrency: 'unbounded',
            },
          );
          return { id: process.id, stdout, stderr, code };
        }),
      );
      expect(result).toEqual({ id: 'job-1', stdout: 'hello world', stderr: 'warn', code: 0 });
      expect(calls.started).toEqual([{ command: `echo 'it'\\''s' fine`, cwd: undefined, env: undefined }]);
      // Exited before the scope closed, so nothing was left to terminate.
      expect(calls.terminated).toEqual([]);
    }),
  );

  it.effect('still terminates a job whose output stream failed', () =>
    Effect.gen(function* () {
      const { provider, calls } = fakeEdge({ failOutput: true });
      const machine = yield* provider.get({ provider: 'sandbox', spaceId: SPACE, id: 'sandbox' });
      yield* Effect.scoped(
        Effect.gen(function* () {
          const process = yield* machine.spawn({ command: 'server' });
          expect(yield* process.exited).toBeNull();
        }),
      );
      expect(calls.terminated).toEqual(['job-1']);
    }),
  );

  it.effect('leaves a detached process running when its scope closes, and re-attaches by id', () =>
    Effect.gen(function* () {
      const { provider, calls } = fakeEdge();
      const machine = yield* provider.get({ provider: 'sandbox', spaceId: SPACE, id: 'sandbox' });
      const scope = yield* Scope.make();
      const process = yield* machine.spawn({ command: 'server', detached: true }).pipe(Scope.provide(scope));
      yield* Scope.close(scope, Exit.void);
      expect(calls.terminated).toEqual([]);

      const { attach } = machine;
      if (!attach) {
        return expect.fail('an EDGE sandbox can re-attach to a process');
      }
      const attached = yield* attach(process.id, { stdout: 6 });
      expect(attached.id).toBe('job-1');
      expect(calls.from.at(-1)).toEqual({ stdout: 6 });
    }),
  );
});
