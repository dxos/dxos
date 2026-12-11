//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { WorkerSandbox, WorkerSandboxBrowser, makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import { type MakeTurnProducer } from '@dxos/agent-runtime';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

/**
 * The code-mode engine as Composer injects it into the assistant plugin: each program runs in a Web Worker on the
 * page's client, never in the page. The client is read per turn, since the sandbox connects to it.
 */
export const codeModeTurnProducer =
  (capabilities: CapabilityManager.CapabilityManager): MakeTurnProducer =>
  (options) => {
    const [client] = capabilities.getAll(ClientCapabilities.Client);
    if (client === undefined) {
      return Effect.die(new Error('Code mode needs the client to connect its sandbox worker to.'));
    }
    const sandbox = WorkerSandbox.make({
      // Read per evaluation: the client's rpc surface is replaced on reconnect.
      echo: () => WorkerSandbox.echoServices(client.services.rpc),
      spawn: WorkerSandboxBrowser.spawn(
        () => new Worker(new URL('./code-mode-worker.ts', import.meta.url), { type: 'module' }),
      ),
    });
    return makeCodeModeTurnProducer({ sandbox })(options);
  };
