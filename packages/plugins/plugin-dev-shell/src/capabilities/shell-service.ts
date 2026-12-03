//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Service from '@dxos/compute/Service';
import * as ShellService from '@dxos/compute/ShellService';

import { Shell } from '#shell';

// The host clamps a request's timeout to its own ceiling, and `exec` promises to wait for the script to finish.
const NO_TIMEOUT = Number.MAX_SAFE_INTEGER;

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** The dev shell takes no environment, so variables are exported at the head of the script. */
const withEnv = (script: string, env: Readonly<Record<string, string>> = {}) =>
  [...Object.entries(env).map(([name, value]) => `export ${name}=${quote(value)}`), script].join('\n');

const service: ShellService.Service = {
  exec: ({ script, cwd, env }) =>
    Effect.tryPromise({
      try: (signal) => Shell.exec({ script: withEnv(script, env), cwd, timeout: NO_TIMEOUT }, { signal }),
      catch: (cause) => new ShellService.ShellError({ message: String(cause), cause }),
    }).pipe(Effect.map(({ exitCode, stdout, stderr }) => ({ exitCode, stdout, stderr }))),
  spawn: ({ command }) =>
    Effect.fail(
      new ShellService.ShellError({
        message: `The dev shell runs scripts to completion and cannot start \`${command}\` as a long-running process.`,
      }),
    ),
};

/** Runs shell commands for processes in the page through the dev server's shell route. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(
      Capabilities.ServiceProvider,
      Service.provide(ShellService.ShellService, {
        lifecycle: 'application',
        make: () => Layer.succeed(ShellService.ShellService, service),
      }),
    ),
  ),
);
