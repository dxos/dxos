//
// Copyright 2026 DXOS.org
//

// Node-only entry: spawns the local sandbox helper. Never import it from a browser bundle.

export * from './sandbox-vite-plugin.ts';
export { runSidecar } from '../local/sidecar.ts';
