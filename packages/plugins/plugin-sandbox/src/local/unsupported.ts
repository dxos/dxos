//
// Copyright 2026 DXOS.org
//

import * as SandboxBackend from '../types/SandboxBackend.ts';

/** Browsers and webviews cannot spawn processes, so there is no local backend there. */
export const getLocalSandboxBackend = (): SandboxBackend.Backend | undefined => undefined;
