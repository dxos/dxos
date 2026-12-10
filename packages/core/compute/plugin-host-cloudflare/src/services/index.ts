//
// Copyright 2026 DXOS.org
//

import type * as Service from '@dxos/compute/Service';

import { agent } from './agent.ts';
import { cancellation } from './cancellation.ts';

/** The services a plugin bundle's host provides beside the shared ones in `@dxos/compute-runtime`'s `EdgeServices`. */
export const providers: readonly Service.AnyProvider[] = [cancellation, agent];
