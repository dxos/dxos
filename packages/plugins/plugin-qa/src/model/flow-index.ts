//
// Copyright 2026 DXOS.org
//

import { type Flow } from './flows.ts';
import flowIndex from './gen/flow-index.json';

/** Every flow of the repository's specs, generated at build time by `deus qa index` (moon `prebuild-flow-index`). */
export const FLOWS: readonly Flow[] = flowIndex;
