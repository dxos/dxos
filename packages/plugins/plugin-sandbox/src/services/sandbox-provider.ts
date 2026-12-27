//
// Copyright 2026 DXOS.org
//

import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Stream from 'effect/Stream';

import * as MachineService from '@dxos/compute/MachineService';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';

import type * as SandboxBackend from '../types/SandboxBackend.ts';
import { type SandboxRecord } from './SandboxClient.ts';

export type SandboxProviderOptions = {
  /** Sandboxes on EDGE. */
  readonly remote: SandboxBackend.Backend;
  /** Sandboxes on this machine; fails where nothing here can run them. */
  readonly local: Effect.Effect<SandboxBackend.Backend, MachineService.MachineError>;
  /** Where a sandbox runs when the caller does not say; read per call. */
  readonly preference: () => MachineService.Location;
};

/**
 * The `sandbox` machine provider: each sandbox, keyed by its space and id, served as a
 * {@link MachineService.Machine} over the backend for its location.
 */
export const makeSandboxProvider = ({ remote, local, preference }: SandboxProviderOptions): MachineService.Provider => {
  const backendFor = (
    location: MachineService.Location = preference(),
  ): Effect.Effect<SandboxBackend.Backend, MachineService.MachineError> =>
    location === 'local' ? local : Effect.succeed(remote);

  return {
    id: MachineService.SANDBOX_PROVIDER,

    // Only a backend that can enumerate is asked; one that cannot run here has no sandboxes to list.
    list: ({ spaceId }) =>
      Effect.forEach(
        ['remote', 'local'] as const,
        (location) =>
          backendFor(location).pipe(
            Effect.flatMap((backend) =>
              backend.list
                ? backend.list(spaceId).pipe(Effect.map((records) => records.map((record) => toInfo(record, location))))
                : Effect.succeed([]),
            ),
            Effect.catch(() => Effect.succeed([])),
          ),
        { concurrency: 'unbounded' },
      ).pipe(Effect.map((lists) => lists.flat())),

    get: (ref) => {
      const { spaceId } = ref;
      if (spaceId === undefined) {
        return Effect.fail(new MachineService.MachineError({ message: 'A sandbox is addressed within a space.' }));
      }
      const location = ref.location ?? preference();
      return Effect.map(backendFor(location), (backend) =>
        toMachine(backend, {
          provider: MachineService.SANDBOX_PROVIDER,
          id: ref.id,
          spaceId,
          location,
          isolated: true,
        }),
      );
    },

    create: ({ spaceId, id, location = preference(), name, baseImage, expiresIn, repositories }) =>
      Effect.gen(function* () {
        const backend = yield* backendFor(location);
        // Refused before anything is made: the sandbox would exist with none of the repositories attached.
        if (repositories?.length && !backend.setRepositories) {
          return yield* Effect.fail(
            new MachineService.MachineError({ message: 'Repositories can be attached only to EDGE sandboxes.' }),
          );
        }
        const record = yield* backend.create(spaceId, id, { name, baseImage, expiresIn, repositories });
        return toMachine(backend, toInfo(record, location));
      }),
  };
};

/** A sandbox always belongs to a space. */
type SandboxInfo = MachineService.MachineInfo & { readonly spaceId: SpaceId };

const toInfo = (record: SandboxRecord, location: MachineService.Location): SandboxInfo => ({
  provider: MachineService.SANDBOX_PROVIDER,
  id: record.id,
  spaceId: record.spaceId,
  location,
  isolated: true,
  name: record.name,
  baseImage: record.baseImage,
  repositories: record.repositories,
  createdAt: record.createdAt,
  expiresAt: record.expiresAt,
});

/** A sandbox as a machine; members its backend lacks are absent, so callers can tell what it can do. */
const toMachine = (backend: SandboxBackend.Backend, info: SandboxInfo): MachineService.Machine => {
  const { id, spaceId } = info;
  const { startJob, job, setRepositories, publish } = backend;
  return {
    info,
    exec: ({ stdin, ...request }) =>
      backend.exec(
        spaceId,
        id,
        stdin === undefined ? request : { ...request, command: withStdin(request.command, stdin) },
      ),
    // A sandbox process is an EDGE job, which outlives its caller; an attached one is ended with the caller's scope.
    spawn: ({ detached, ...options }) => {
      if (!startJob) {
        return Effect.fail(
          new MachineService.MachineError({ message: 'Local sandboxes cannot stream a process; use exec.' }),
        );
      }
      const started = Effect.flatMap(startJob.call(backend, spaceId, id, toJobRequest(options)), (job) => fromJob(job));
      return detached ? started : Effect.acquireRelease(started, (process) => process.kill());
    },
    ...(job && { attach: (jobId, from) => fromJob(job.call(backend, spaceId, id, jobId), from) }),
    readFile: (path) => backend.readFileBytes(spaceId, id, path),
    writeFile: (path, content) => backend.writeFile(spaceId, id, path, content),
    listFiles: (path) => backend.listFiles(spaceId, id, path),
    ...(backend.kind === 'edge' && {
      exposePort: (port, options) => backend.exposePort(spaceId, id, port, options),
    }),
    ...(publish && { publish: (path) => publish.call(backend, spaceId, id, path) }),
    ...(setRepositories && {
      setRepositories: (repositories) =>
        setRepositories
          .call(backend, spaceId, id, repositories)
          .pipe(Effect.map((record) => toInfo(record, info.location))),
    }),
  };
};

/** Sandbox backends take no stdin, so the payload travels base64-encoded in the command line and is piped in. */
const withStdin = (command: string, stdin: string): string =>
  `printf '%s' '${Base64.encode(stdin)}' | base64 -d | bash -c ${MachineService.quote(command)}`;

/** A job runs a bash command line, so the executable and its arguments are quoted into one. */
const toJobRequest = ({
  command,
  args = [],
  cwd,
  env,
}: Omit<MachineService.SpawnOptions, 'detached'>): SandboxBackend.JobRequest => ({
  command: [command, ...args].map(MachineService.quote).join(' '),
  cwd,
  env,
});

/** A job as a process: its output, from `from`, and its stdin as byte streams. */
const fromJob = Effect.fn('fromJob')(function* (job: SandboxBackend.Job, from?: MachineService.OutputOffsets) {
  const stdout = pushable();
  const stderr = pushable();
  const exited = yield* Deferred.make<number | null>();
  // Only the job's own exit event proves it ended; a lost output stream completes `exited` but must not stop a kill.
  let confirmedExit = false;
  const encoder = new TextEncoder();

  yield* job.output(from).pipe(
    Stream.runForEach((event) =>
      Effect.sync(() => {
        switch (event.type) {
          case 'stdout':
            stdout.push(encoder.encode(event.data));
            break;
          case 'stderr':
            stderr.push(encoder.encode(event.data));
            break;
          case 'exit':
            confirmedExit = true;
            Deferred.doneUnsafe(exited, Effect.succeed(event.exitCode));
            break;
          case 'error':
            stderr.push(encoder.encode(event.message));
            break;
        }
      }),
    ),
    Effect.catch((error) => Effect.sync(() => stderr.push(encoder.encode(error.message)))),
    Effect.ensuring(
      Effect.sync(() => {
        stdout.close();
        stderr.close();
      }).pipe(Effect.andThen(Deferred.succeed(exited, null))),
    ),
    Effect.forkDetach,
  );

  const decoder = new TextDecoder();
  const send = (data: string) =>
    data.length > 0 ? EffectEx.runPromise(job.stdin(Stream.make(data))) : Promise.resolve();

  return {
    id: job.id,
    stdin: new WritableStream<Uint8Array>({
      write: (chunk) => send(decoder.decode(chunk, { stream: true })),
      close: () => send(decoder.decode()),
    }),
    stdout: stdout.readable,
    stderr: stderr.readable,
    exited: Deferred.await(exited),
    kill: (signal?: MachineService.Signal) =>
      Effect.suspend(() => (confirmedExit ? Effect.void : job.terminate(signal).pipe(Effect.ignore))),
  } satisfies MachineService.Process;
});

/** A byte stream written from outside; a reader that cancelled stops further writes. */
const pushable = () => {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const readable = new ReadableStream<Uint8Array>({
    start: (started) => {
      controller = started;
    },
    cancel: () => {
      controller = undefined;
    },
  });
  return {
    readable,
    push: (chunk: Uint8Array) => controller?.enqueue(chunk),
    close: () => {
      controller?.close();
      controller = undefined;
    },
  };
};
