//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';

import * as Shell from './Shell.ts';

export const INFO: MachineService.MachineInfo = {
  provider: MachineService.HOST_PROVIDER,
  id: MachineService.HOST_PROVIDER,
  location: 'local',
  isolated: false,
};

/**
 * The developer's machine, reached through the dev server serving this page (the dev shell's vite route).
 * The route runs a script to completion, so this machine cannot stream a process; files travel through
 * scripts too, under the route's root.
 */
export const make = (send: typeof Shell.exec = Shell.exec): MachineService.Machine => {
  const exec: MachineService.Machine['exec'] = ({ command, cwd, env, timeout, stdin }) =>
    Effect.tryPromise({
      try: (signal) => send({ script: withEnv(command, env), cwd, timeout, stdin }, { signal }),
      catch: (cause) =>
        new MachineService.MachineError({ message: cause instanceof Error ? cause.message : String(cause), cause }),
    }).pipe(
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
    );

  return {
    info: INFO,
    exec,
    ...MachineService.scriptFiles(exec),
    // The route kills the whole process group when a script ends, so nothing it starts can stream or outlive it.
    spawn: () =>
      Effect.fail(
        new MachineService.MachineError({
          message: "The dev server's host runs commands to completion; it cannot stream a process.",
        }),
      ),
  };
};

/** The `host` provider: the developer's machine through the dev server. */
export const provider = (send?: typeof Shell.exec): MachineService.Provider => {
  const machine = make(send);
  return {
    id: MachineService.HOST_PROVIDER,
    list: () => Effect.succeed([INFO]),
    get: (ref) =>
      ref.id === INFO.id
        ? Effect.succeed(machine)
        : Effect.fail(new MachineService.MachineError({ message: `No host machine '${ref.id}'.` })),
  };
};

/** The route takes no environment, so variables are exported ahead of the script. */
const withEnv = (command: string, env: Readonly<Record<string, string>> = {}): string => {
  const exports = Object.entries(env).map(([name, value]) => `export ${name}=${MachineService.quote(value)}`);
  return exports.length > 0 ? `${exports.join('\n')}\n${command}` : command;
};
