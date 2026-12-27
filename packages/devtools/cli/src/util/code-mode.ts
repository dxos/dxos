//
// Copyright 2026 DXOS.org
//

import { type Sandbox, WorkerSandbox } from '@dxos/agent-code-mode';
import { type Client } from '@dxos/client';

declare global {
  // Substituted by `scripts/build.ts` while bundling.
  // eslint-disable-next-line no-var
  var DX_CLI_BUNDLED: boolean | undefined;
}

/**
 * The worker's module. A compiled binary embeds it as a second entrypoint, which bun files beside the
 * binary's root under the path it had from the entrypoints' common directory, compiled to `.js`.
 */
const workerEntry = (): URL =>
  globalThis.DX_CLI_BUNDLED
    ? new URL('./workers/code-mode-worker.js', import.meta.url)
    : new URL('../workers/code-mode-worker.ts', import.meta.url);

/**
 * Where the CLI runs code-mode programs: a worker thread on its own ECHO client, served by this process's client,
 * as Composer runs an agent's `eval` calls in a Web Worker.
 */
export const workerSandbox = (client: Client): Sandbox.Sandbox =>
  WorkerSandbox.make({
    // Read per evaluation: the client's rpc surface is replaced on reconnect.
    echo: () => WorkerSandbox.echoServices(client.services.rpc),
    entry: workerEntry(),
  });
