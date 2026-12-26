//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import { type ChildProcess, spawn as spawnChild } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type Readable } from 'node:stream';

import * as MachineService from '@dxos/compute/MachineService';
import { log } from '@dxos/log';

/** How long a child has to exit after SIGTERM before it is sent SIGKILL. */
const KILL_GRACE = '5 seconds';

export const HOST_INFO: MachineService.MachineInfo = {
  provider: MachineService.HOST_PROVIDER,
  id: MachineService.HOST_PROVIDER,
  location: 'local',
  isolated: false,
};

/**
 * The machine this Node.js process runs on, over `node:child_process` and `node:fs`. Every process still
 * running when `scope` closes (its compute process ended) is killed, whatever scope its caller used.
 */
export const make: Effect.Effect<MachineService.Machine, never, Scope.Scope> = Effect.gen(function* () {
  const running = new Set<MachineService.Process>();
  yield* Effect.addFinalizer(() =>
    Effect.forEach(running, (child) => child.kill(), { concurrency: 'unbounded', discard: true }),
  );

  const track = (child: MachineService.Process) => Effect.sync(() => running.add(child));
  const untrack = (child: MachineService.Process) => Effect.sync(() => running.delete(child));

  const spawn = ({ detached, ...options }: MachineService.SpawnOptions) =>
    (detached
      ? // Outlives the caller's scope; the service's finalizer still ends it with the compute process.
        start(options).pipe(
          Effect.tap(track),
          Effect.tap((child) => Effect.forkDetach(child.exited.pipe(Effect.ensuring(untrack(child))))),
        )
      : Effect.acquireRelease(start(options).pipe(Effect.tap(track)), (child) =>
          child.kill().pipe(Effect.ensuring(untrack(child))),
        )
    ).pipe(Effect.withSpan('MachineService.spawn', { attributes: { command: options.command, detached } }));

  const exec = ({ command, timeout, stdin, ...options }: MachineService.ExecRequest) =>
    Effect.scoped(
      Effect.gen(function* () {
        const started = Date.now();
        const child = yield* spawn({ ...options, command: 'bash', args: ['-c', command] });
        // Fed alongside the output, inside the timeout: a command that never reads a large stdin would block the write.
        const feed = Effect.promise(async () => {
          const writer = child.stdin.getWriter();
          if (stdin !== undefined) {
            // A command that exits without reading its input rejects the write; its result still stands.
            await writer
              .write(new TextEncoder().encode(stdin))
              .catch((error) => log('command did not read its stdin', { error: String(error) }));
          }
          await writer.close().catch((error) => log('command stdin already closed', { error: String(error) }));
        });
        const collect = Effect.all([text(child.stdout), text(child.stderr), child.exited, feed], {
          concurrency: 'unbounded',
        }).pipe(Effect.map(([stdout, stderr, exitCode]) => [stdout, stderr, exitCode] as const));
        // A timed-out command is killed by the scope closing, and reported as not exiting on its own.
        const [stdout, stderr, exitCode] = yield* timeout === undefined
          ? collect
          : collect.pipe(
              Effect.timeoutOrElse({
                duration: timeout,
                orElse: () => Effect.succeed(['', `timed out after ${timeout}ms`, undefined] as const),
              }),
            );
        return {
          stdout,
          stderr,
          exitCode: exitCode ?? -1,
          success: exitCode === 0,
          timedOut: exitCode === undefined,
          cwd: options.cwd ?? process.cwd(),
          durationMs: Date.now() - started,
        };
      }),
    );

  const fail = (path: string) => (cause: unknown) =>
    new MachineService.MachineError({ message: describe(cause), cause, context: { path } });

  return {
    info: HOST_INFO,
    spawn,
    exec,
    readFile: (path) =>
      Effect.tryPromise({ try: () => readFile(path), catch: fail(path) }).pipe(
        Effect.map((buffer) => {
          const bytes = new Uint8Array(buffer);
          return { bytes, type: isText(bytes) ? 'text/plain' : 'application/octet-stream' };
        }),
      ),
    writeFile: (path, content) =>
      Effect.tryPromise({
        try: async () => {
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, content);
        },
        catch: fail(path),
      }),
    listFiles: (path) =>
      Effect.tryPromise({
        try: async () => {
          const entries = await readdir(path, { withFileTypes: true });
          return Promise.all(
            entries.map(async (entry): Promise<MachineService.FileEntry> => {
              if (entry.isDirectory()) {
                return { name: entry.name, type: 'directory' };
              }
              const { size } = await stat(join(path, entry.name));
              return { name: entry.name, type: 'file', size };
            }),
          );
        },
        catch: fail(path),
      }),
  } satisfies MachineService.Machine;
});

/** The `host` provider: one machine, the one this process runs on. */
export const provider: MachineService.ProviderFactory = Effect.map(make, (machine): MachineService.Provider => ({
  id: MachineService.HOST_PROVIDER,
  list: () => Effect.succeed([machine.info]),
  get: (ref) =>
    ref.id === machine.info.id
      ? Effect.succeed(machine)
      : MachineService.isAbsolutePath(ref.id)
        ? Effect.succeed(MachineService.inDirectory(machine, ref.id))
        : Effect.fail(new MachineService.MachineError({ message: `No host machine '${ref.id}'.` })),
}));

/** {@link MachineService.MachineService} with the host alone: for tests and runtimes with no sandboxes. */
export const layer: Layer.Layer<MachineService.MachineService> = MachineService.layer([provider]);

const start = (
  options: MachineService.SpawnOptions,
): Effect.Effect<MachineService.Process, MachineService.MachineError> =>
  Effect.callback<MachineService.Process, MachineService.MachineError>((resume) => {
    const child = spawnChild(options.command, [...(options.args ?? [])], {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    // Stays for the child's lifetime: an `error` with no listener (say, after startup was interrupted) crashes the host.
    child.on('error', (error) => log('machine child error', { command: options.command, error: error.message }));
    // A missing executable is reported by an `error` event after `spawn` returns, not by a throw.
    const onError = (error: Error) =>
      resume(
        Effect.fail(
          new MachineService.MachineError({
            message: error.message,
            cause: error,
            context: { command: options.command },
          }),
        ),
      );
    const onSpawn = () => {
      child.off('error', onError);
      resume(Effect.succeed(wrap(child)));
    };
    child.once('error', onError);
    child.once('spawn', onSpawn);
    // Interrupted before `spawn` fired, the release below was never registered, so the child is killed here.
    return Effect.sync(() => {
      child.off('error', onError);
      child.off('spawn', onSpawn);
      child.kill();
    });
  });

const wrap = (child: ChildProcess): MachineService.Process => {
  // EPIPE from a child that exited mid-write already rejects that write; unlistened, it would crash the host.
  child.stdin?.on('error', (error) => log('machine child stdin closed', { pid: child.pid, error: error.message }));
  const exit = new Promise<number | null>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(child.exitCode);
    } else {
      child.once('exit', (code) => resolve(code));
    }
  });
  return {
    id: String(child.pid),
    stdin: new WritableStream<Uint8Array>({
      write: (chunk) =>
        new Promise<void>((resolve, reject) =>
          child.stdin?.write(chunk, (error) => (error ? reject(error) : resolve())),
        ),
      close: () => {
        child.stdin?.end();
      },
      abort: () => {
        child.stdin?.destroy();
      },
    }),
    stdout: readable(child.stdout),
    stderr: readable(child.stderr),
    exited: Effect.promise(() => exit),
    kill: (signal = 'SIGTERM') =>
      Effect.suspend(() => {
        if (child.exitCode !== null || child.signalCode !== null) {
          return Effect.void;
        }
        child.kill(signal);
        // A child that ignores SIGTERM would otherwise hold the closing scope open indefinitely.
        return Effect.promise(() => exit).pipe(
          Effect.timeout(KILL_GRACE),
          Effect.catch(() => Effect.sync(() => child.kill('SIGKILL')).pipe(Effect.andThen(Effect.promise(() => exit)))),
          Effect.asVoid,
        );
      }),
  };
};

const readable = (stream: Readable | null): ReadableStream<Uint8Array> => {
  // A reader that cancelled has already closed the controller, so later events must not touch it.
  let open = true;
  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      if (!stream) {
        controller.close();
        return;
      }
      stream.on('data', (chunk: Buffer) => {
        if (open) {
          controller.enqueue(new Uint8Array(chunk));
        }
      });
      stream.once('end', () => {
        if (open) {
          open = false;
          controller.close();
        }
      });
      stream.once('error', (error) => {
        if (open) {
          open = false;
          controller.error(error);
        }
      });
    },
    cancel: () => {
      open = false;
      stream?.destroy();
    },
  });
};

const text = (stream: ReadableStream<Uint8Array>): Effect.Effect<string> =>
  Effect.promise(() => new Response(stream).text());

const isText = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !bytes.includes(0);
  } catch {
    return false;
  }
};

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
