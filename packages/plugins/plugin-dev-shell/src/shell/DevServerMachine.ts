//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Result from 'effect/Result';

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
export const make = (exec: typeof Shell.exec = Shell.exec): MachineService.Machine => {
  const run = (request: Shell.Request) =>
    Effect.tryPromise({
      try: (signal) => exec(request, { signal }),
      catch: (cause) =>
        new MachineService.MachineError({ message: cause instanceof Error ? cause.message : String(cause), cause }),
    });

  /** A transfer script whose failure is the call's, not a command result the caller reads. */
  const transfer = (label: string, request: Shell.Request) =>
    Effect.flatMap(run(request), (result) =>
      result.exitCode === 0
        ? Effect.succeed(result.stdout)
        : Effect.fail(new MachineService.MachineError({ message: `${label}: ${result.stderr.trim() || 'failed'}` })),
    );

  return {
    info: INFO,
    exec: ({ command, cwd, env, timeout, background, stdin }) =>
      background
        ? Effect.fail(
            new MachineService.MachineError({
              message: "The dev server's host kills what a script leaves running; run the server in the foreground.",
            }),
          )
        : Effect.map(
            run({ script: withEnv(command, env), cwd, timeout, stdin }),
            (result): MachineService.ExecResult => ({
              stdout: result.stdout,
              stderr: result.stderr,
              exitCode: result.exitCode ?? -1,
              success: result.exitCode === 0,
              signal: result.signal,
              timedOut: result.timedOut,
              truncated: result.truncated,
              cwd: result.cwd,
              durationMs: result.durationMs,
            }),
          ),
    spawn: () =>
      Effect.fail(
        new MachineService.MachineError({
          message: "The dev server's host runs commands to completion; it cannot stream a process.",
        }),
      ),
    readFile: (path) =>
      transfer(`read ${path}`, { script: `base64 < ${MachineService.quote(path)}` }).pipe(
        Effect.flatMap((encoded) =>
          Result.match(Base64.decode(encoded.replace(/\s/g, '')), {
            onSuccess: (bytes) =>
              Effect.succeed({ bytes, type: isText(bytes) ? 'text/plain' : 'application/octet-stream' }),
            onFailure: (cause) =>
              Effect.fail(new MachineService.MachineError({ message: `read ${path}: malformed`, cause })),
          }),
        ),
      ),
    writeFile: (path, content) =>
      transfer(`write ${path}`, {
        script: `f=${MachineService.quote(path)}; mkdir -p -- "$(dirname -- "$f")" && base64 -d > "$f"`,
        stdin: Base64.encode(content),
      }).pipe(Effect.asVoid),
    listFiles: (path) =>
      transfer(`list ${path}`, {
        // One `type<TAB>size<TAB>name` line per entry.
        script: [
          `d=${MachineService.quote(path)}`,
          '[ -d "$d" ] || { echo "not a directory" >&2; exit 2; }',
          'for f in "$d"/* "$d"/.[!.]* "$d"/..?*; do',
          '  [ -e "$f" ] || [ -L "$f" ] || continue',
          `  if [ -d "$f" ]; then printf 'd\\t\\t%s\\n' "\${f##*/}"`,
          `  else printf 'f\\t%s\\t%s\\n' "$(wc -c < "$f" | tr -d ' ')" "\${f##*/}"; fi`,
          'done',
        ].join('\n'),
      }).pipe(Effect.map(parseListing)),
  };
};

/** The `host` provider: the developer's machine through the dev server. */
export const provider = (exec?: typeof Shell.exec): MachineService.Provider => {
  const machine = make(exec);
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

const parseListing = (text: string): MachineService.FileEntry[] =>
  text
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line): MachineService.FileEntry => {
      const [kind, size, ...rest] = line.split('\t');
      const name = rest.join('\t');
      return kind === 'd' ? { name, type: 'directory' } : { name, type: 'file', size: Number(size) };
    });

const isText = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !bytes.includes(0);
  } catch {
    return false;
  }
};
