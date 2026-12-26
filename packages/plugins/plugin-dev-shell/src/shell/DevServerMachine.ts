//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';

import * as Shell from './Shell.ts';

/** The provider the dev shell's own operations address, whatever the platform's host is. */
export const PROVIDER = 'dev-server';

const info = (provider: string): MachineService.MachineInfo => ({
  provider,
  id: provider,
  location: 'local',
  isolated: false,
});

/** The route clamps a requested timeout to its maximum; `exec` waits for the command, as on any other host. */
const NO_TIMEOUT = Number.MAX_SAFE_INTEGER;

export type Options = {
  /** Origin the dev server answers on; the page's own when unset. */
  readonly origin?: string;
  /** The provider id the machine is served under: {@link PROVIDER}, or `host` where the platform has none. */
  readonly provider?: string;
  /** Absolute directory everything runs in and is held to; the dev server's own root when unset. */
  readonly root?: string;
};

/**
 * The developer's machine, reached through the dev server serving this page (the dev shell's vite routes): one runs a
 * script to completion, so this machine cannot stream a process, and one reads, writes and lists files under the root.
 */
export const make = ({ origin = '', provider = PROVIDER, root }: Options = {}): MachineService.Machine => {
  const routes = { exec: `${origin}${Shell.PATH}`, files: `${origin}${Shell.FILES_PATH}` };
  const call = <A>(run: (signal: AbortSignal) => Promise<A>) =>
    Effect.tryPromise({
      try: run,
      catch: (cause) =>
        new MachineService.MachineError({ message: cause instanceof Error ? cause.message : String(cause), cause }),
    });

  return {
    info: { ...info(provider), ...(root !== undefined && { id: root }) },
    exec: ({ command, cwd, env, timeout, stdin }) =>
      call((signal) =>
        // With no limit asked for, the route's own ceiling applies rather than its short default.
        Shell.exec(
          { root, script: withEnv(command, env), cwd, timeout: timeout ?? NO_TIMEOUT, stdin },
          { signal, path: routes.exec },
        ),
      ).pipe(
        Effect.map((result): MachineService.ExecResult => ({
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode ?? -1,
          success: result.exitCode === 0,
          signal: result.signal,
          timedOut: result.timedOut,
          truncated: result.truncated,
          cwd: result.cwd,
          durationMs: result.durationMs,
        })),
      ),
    // The route kills the whole process group when a script ends, so nothing it starts can stream or outlive it.
    spawn: () =>
      Effect.fail(
        new MachineService.MachineError({
          message: "The dev server's host runs commands to completion; it cannot stream a process.",
        }),
      ),
    readFile: (path) =>
      call((signal) => Shell.readFile(path, { signal, path: routes.files, root })).pipe(
        Effect.map((bytes) => ({ bytes, type: isText(bytes) ? 'text/plain' : 'application/octet-stream' })),
      ),
    writeFile: (path, content) =>
      call((signal) => Shell.writeFile(path, content, { signal, path: routes.files, root })),
    listFiles: (path) => call((signal) => Shell.listFiles(path, { signal, path: routes.files, root })),
  };
};

/**
 * A provider of the developer's machine through the dev server, under `options.provider`. An absolute path as the id
 * names the same machine held to that directory.
 */
export const provider = (options: Options = {}): MachineService.Provider => {
  const machine = make(options);
  return {
    id: machine.info.provider,
    list: () => Effect.succeed([machine.info]),
    get: (ref) =>
      ref.id === machine.info.id
        ? Effect.succeed(machine)
        : isAbsolute(ref.id)
          ? Effect.succeed(make({ ...options, root: ref.id }))
          : Effect.fail(
              new MachineService.MachineError({ message: `No ${machine.info.provider} machine '${ref.id}'.` }),
            ),
  };
};

/** The dev server's machine, as the dev shell's operations reach it. */
export const get = MachineService.get({ provider: PROVIDER, id: PROVIDER });

/** The dev server's machine held to `root`, an absolute directory. */
export const at = (root: string) => MachineService.get({ provider: PROVIDER, id: root });

const isAbsolute = (path: string): boolean => path.startsWith('/');

/** The route takes no environment, so variables are exported ahead of the script. */
const withEnv = (command: string, env: Readonly<Record<string, string>> = {}): string => {
  const exports = Object.entries(env).map(([name, value]) => `export ${name}=${MachineService.quote(value)}`);
  return exports.length > 0 ? `${exports.join('\n')}\n${command}` : command;
};

const isText = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !bytes.includes(0);
  } catch {
    return false;
  }
};
