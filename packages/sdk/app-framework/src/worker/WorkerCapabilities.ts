//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';

import { type Config } from '@dxos/config';
import type * as Hook from '@dxos/effect/Hook';
import { type RpcRouter } from '@dxos/rpc';

import * as Capability from '../core/capability.ts';

/** What the base worker hands its plugin modules. */
export interface HostService {
  /** The config the tab initialized the worker with. */
  readonly config: Config;
  /** Whether the app is a native one; a worker sees none of the globals that tell a page. */
  readonly isNativeApp: boolean;
  /** The worker's hook bus; provide it as `Hook.Controller` to subscribe or emit. */
  readonly hooks: Hook.ControllerService;
  /** Serves RPC groups to every tab session, current and future. */
  readonly router: RpcRouter.Service;
  /** Asks the worker to terminate, as when a reset has finished; `reason` is reported to the leader tab. */
  readonly requestShutdown: (reason: string) => Effect.Effect<void>;
  /** Tears down the layer stack ahead of the worker, as a reset does before wiping storage. */
  readonly closeStack: Effect.Effect<void>;
  /** Sends a progress status to every connected tab, which extends the tab's connection timeout while startup runs. */
  readonly reportStatus: (status: unknown) => void;
}

/** Contributed by the base worker before any plugin module activates. */
export const Host = Capability.makeSingleton<HostService>()('org.dxos.app-framework.capability.workerHost');
