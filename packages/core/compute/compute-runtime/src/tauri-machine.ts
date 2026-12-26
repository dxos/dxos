//
// Copyright 2026 DXOS.org
//

import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import type * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';

import * as MachineService from '@dxos/compute/MachineService';
import { log } from '@dxos/log';

/**
 * Name of the scoped shell command in the desktop app's Tauri capability: `/bin/bash -c <script>`, the only program
 * the webview may start on the host besides its bundled helpers.
 */
export const BASH_COMMAND = 'bash';

/** Stdin travels base64-encoded in the `bash -c` argument, which Linux caps at 128 KiB (`MAX_ARG_STRLEN`). */
const MAX_STDIN_ENCODED = 96 * 1024;

export const HOST_INFO: MachineService.MachineInfo = {
  provider: MachineService.HOST_PROVIDER,
  id: MachineService.HOST_PROVIDER,
  location: 'local',
  isolated: false,
};

/** The part of the shell plugin's `Command` (with the `raw` encoding) this machine uses. */
export interface ShellCommand {
  readonly stdout: { on(event: 'data', listener: (chunk: Uint8Array) => void): unknown };
  readonly stderr: { on(event: 'data', listener: (chunk: Uint8Array) => void): unknown };
  on(event: 'close', listener: (payload: { code: number | null; signal: number | null }) => void): unknown;
  on(event: 'error', listener: (error: string) => void): unknown;
  spawn(): Promise<ShellChild>;
}

export interface ShellChild {
  readonly pid: number;
  write(data: Uint8Array): Promise<void>;
  kill(): Promise<void>;
}

/** Starts `bash -c <script>`; the shell plugin's own `Command.create`, injectable for tests. */
export type CreateCommand = (
  script: string,
  options: { cwd?: string; env?: Record<string, string> },
) => Promise<ShellCommand>;

/** The part of the fs plugin this machine uses; the desktop capability scopes it to the whole disk. */
export interface Filesystem {
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  mkdir(path: string, options: { recursive: boolean }): Promise<void>;
  readDir(path: string): Promise<readonly { name: string; isDirectory: boolean }[]>;
  stat(path: string): Promise<{ size: number }>;
}

/** What the machine runs on; the Tauri plugins unless a test supplies its own. */
export type Options = {
  readonly createCommand?: CreateCommand;
  readonly filesystem?: () => Promise<Filesystem>;
};

const filesystem = (): Promise<Filesystem> => import('@tauri-apps/plugin-fs');

const createCommand: CreateCommand = async (script, options) => {
  const { Command } = await import('@tauri-apps/plugin-shell');
  return Command.create(BASH_COMMAND, ['-c', script], { ...options, encoding: 'raw' });
};

/**
 * The desktop the app runs on, through the Tauri shell plugin's scoped `bash -c`. Every process still running when
 * `scope` closes (its compute process ended) is killed, whatever scope its caller used.
 *
 * The shell plugin cannot close a child's stdin, so `exec` passes its `stdin` inside the script, and a spawned
 * process never sees end of input. It kills with SIGKILL whatever signal is asked for, and only the process itself:
 * a grandchild it started runs on until it exits.
 */
export const make = ({
  createCommand: create = createCommand,
  filesystem: loadFilesystem = filesystem,
}: Options = {}): Effect.Effect<MachineService.Machine, never, Scope.Scope> =>
  Effect.gen(function* () {
    const running = new Set<MachineService.Process>();
    yield* Effect.addFinalizer(() =>
      Effect.forEach(running, (child) => child.kill(), { concurrency: 'unbounded', discard: true }),
    );
    const track = (child: MachineService.Process) => Effect.sync(() => running.add(child));
    const untrack = (child: MachineService.Process) => Effect.sync(() => running.delete(child));

    const startScript = (script: string, options: Pick<MachineService.SpawnOptions, 'cwd' | 'env'>) =>
      start(create, script, options).pipe(
        Effect.tap(track),
        Effect.tap((child) => Effect.forkDetach(child.exited.pipe(Effect.ensuring(untrack(child))))),
      );

    const files = <A>(path: string, run: (fs: Filesystem) => Promise<A>) =>
      Effect.tryPromise({
        try: async () => run(await loadFilesystem()),
        catch: (cause) =>
          new MachineService.MachineError({
            message: `${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
            cause,
            context: { path },
          }),
      });

    const spawn = ({ command, args = [], detached, cwd, env }: MachineService.SpawnOptions) => {
      // `exec` so the process is bash's own pid, and a kill reaches it rather than the shell around it.
      const started = startScript(`exec ${[command, ...args].map(MachineService.quote).join(' ')}`, { cwd, env });
      return (
        detached
          ? started
          : Effect.acquireRelease(started, (child) => child.kill().pipe(Effect.ensuring(untrack(child))))
      ).pipe(Effect.withSpan('MachineService.spawn', { attributes: { command, detached } }));
    };

    const exec: MachineService.Machine['exec'] = ({ command, cwd, env, timeout, stdin }) =>
      Effect.scoped(
        Effect.gen(function* () {
          const begun = Date.now();
          // The shell plugin cannot close stdin, so input comes from the script itself and never from the pipe.
          const encoded = stdin === undefined ? undefined : Base64.encode(stdin);
          if (encoded !== undefined && encoded.length > MAX_STDIN_ENCODED) {
            return yield* Effect.fail(
              new MachineService.MachineError({
                message: `The desktop host takes at most ${(MAX_STDIN_ENCODED / 4) * 3} bytes of stdin; write larger input to a file.`,
                context: { size: encoded.length },
              }),
            );
          }
          const script =
            encoded === undefined
              ? `{\n${command}\n} < /dev/null`
              : `printf '%s' '${encoded}' | base64 -d | bash -c ${MachineService.quote(command)}`;
          const child = yield* Effect.acquireRelease(startScript(script, { cwd, env }), (child) => child.kill());
          const collect = Effect.all([text(child.stdout), text(child.stderr), child.exited], {
            concurrency: 'unbounded',
          });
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
            durationMs: Date.now() - begun,
          };
        }),
      );

    return {
      info: HOST_INFO,
      exec,
      spawn,
      readFile: (path) =>
        files(path, (fs) => fs.readFile(path)).pipe(
          Effect.map((bytes) => ({ bytes, type: isText(bytes) ? 'text/plain' : 'application/octet-stream' })),
        ),
      writeFile: (path, content) =>
        files(path, async (fs) => {
          await fs.mkdir(dirname(path), { recursive: true });
          await fs.writeFile(path, content);
        }),
      listFiles: (path) =>
        files(path, async (fs) => {
          const entries = await fs.readDir(path);
          return Promise.all(
            entries.map(async ({ name, isDirectory }): Promise<MachineService.FileEntry> =>
              isDirectory
                ? { name, type: 'directory' }
                : { name, type: 'file', size: (await fs.stat(joinPath(path, name))).size },
            ),
          );
        }),
    } satisfies MachineService.Machine;
  });

/** The `host` provider: one machine, the desktop the app runs on. */
export const provider = (options?: Options): MachineService.ProviderFactory =>
  Effect.map(make(options), (machine): MachineService.Provider => ({
    id: MachineService.HOST_PROVIDER,
    list: () => Effect.succeed([machine.info]),
    get: (ref) =>
      ref.id === machine.info.id
        ? Effect.succeed(machine)
        : MachineService.isAbsolutePath(ref.id)
          ? Effect.succeed(MachineService.inDirectory(machine, ref.id))
          : Effect.fail(new MachineService.MachineError({ message: `No host machine '${ref.id}'.` })),
  }));

/** {@link MachineService.MachineService} with the desktop host alone. */
export const layer = (options?: Options): Layer.Layer<MachineService.MachineService> =>
  MachineService.layer([provider(options)]);

const start = Effect.fn('TauriMachine.start')(function* (
  create: CreateCommand,
  script: string,
  { cwd, env }: Pick<MachineService.SpawnOptions, 'cwd' | 'env'>,
) {
  const stdout = pushable();
  const stderr = pushable();
  const exited = yield* Deferred.make<number | null>();
  const child = yield* Effect.tryPromise({
    try: async () => {
      const command = await create(script, { cwd, env: env && { ...env } });
      command.stdout.on('data', (chunk) => stdout.push(chunk));
      command.stderr.on('data', (chunk) => stderr.push(chunk));
      command.on('close', ({ code, signal }) => {
        stdout.close();
        stderr.close();
        Deferred.doneUnsafe(exited, Effect.succeed(signal !== null && code === null ? null : code));
      });
      command.on('error', (error) => log('desktop host process error', { error }));
      return command.spawn();
    },
    catch: (cause) =>
      new MachineService.MachineError({
        message: `The desktop host could not start bash: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      }),
  });

  return {
    id: String(child.pid),
    stdin: new WritableStream<Uint8Array>({
      write: (chunk) => child.write(chunk),
    }),
    stdout: stdout.readable,
    stderr: stderr.readable,
    exited: Deferred.await(exited),
    // SIGKILL is final, so the kill does not wait for the close event, which a grandchild holding the pipes delays.
    kill: () =>
      Effect.suspend(() =>
        Deferred.isDoneUnsafe(exited)
          ? Effect.void
          : Effect.promise(() =>
              child.kill().catch((error) => log('desktop host process already gone', { pid: child.pid, error })),
            ),
      ),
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

/** The webview has no `node:path`; the host is POSIX (the desktop capability covers macOS and Linux). */
const dirname = (path: string): string => {
  const index = path.replace(/\/+$/, '').lastIndexOf('/');
  return index <= 0 ? '/' : path.slice(0, index);
};

const joinPath = (directory: string, name: string): string => `${directory.replace(/\/+$/, '')}/${name}`;

const isText = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !bytes.includes(0);
  } catch {
    return false;
  }
};

const text = (stream: ReadableStream<Uint8Array>): Effect.Effect<string> =>
  Effect.promise(() => new Response(stream).text());
