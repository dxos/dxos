//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';

/** One batch of a script isolate's channel. */
export type Send = (batch: unknown[]) => Promise<void>;

/**
 * Runs code-mode scripts in isolates the host keeps, for a runtime that cannot evaluate code itself (a plugin bundle
 * on EDGE, spec D-36). The host serves the script's database; every other call the script makes comes back over the
 * channel, `post` and `attach`, for the caller's code-mode sandbox to serve. `init` is that sandbox's start message.
 * Settles when the caller lets the isolate go.
 */
// The key must never change: a bundle and its host can carry different copies of `@dxos/compute`.
export class Service extends Context.Service<
  Service,
  {
    readonly runScript: (init: unknown, post: Send, attach: (deliver: Send) => Promise<void>) => Promise<void>;
    /** Re-reads the caller's documents after a script wrote to them through the host. */
    readonly refresh: () => Promise<void>;
  }
>()('@dxos/compute/ScriptHost') {}
