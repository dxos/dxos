//
// Copyright 2026 DXOS.org
//

import type * as Service from '@dxos/compute/Service';

import { agent, processManager } from './agent.ts';
import { cancellation } from './cancellation.ts';

// A host that runs a process rather than a bundle (compute-service's meeting participant) provides the same `Agent.Service`.
export { agent, processManager };

/** The services a plugin bundle's host provides beside the shared ones in `@dxos/compute-runtime`'s `EdgeServices`. */
export const providers: readonly Service.AnyProvider[] = [cancellation, agent];
