//
// Copyright 2026 DXOS.org
//

/** Path under an EDGE origin where compute-service serves the script runtime (`@dxos/edge-compute/script-runtime`). */
export const SCRIPT_RUNTIME_PATH = 'compute/script-runtime/';

/**
 * The script runtime of the EDGE a script deploys to, so the bundle is built against the packages that EDGE runs.
 */
export const getScriptRuntimeUrl = (edgeUrl: string): string =>
  new URL(SCRIPT_RUNTIME_PATH, edgeUrl.replace(/\/*$/, '/')).href;
