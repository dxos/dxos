//
// Copyright 2026 DXOS.org
//

/// <reference types="vite/client" />

import automergeWasmUrl from '@automerge/automerge/automerge.wasm?url';
import { initializeWasm } from '@automerge/automerge/slim';
import subductionWasmUrl from '@automerge/subduction/wasm?url';

import { initSync as initSubductionSync } from './subduction-wasm.js';

let initialized: Promise<void> | undefined;

/**
 * Initializes the automerge and subduction wasm for this realm (page or worker) under
 * `slimWasmPlugin`, whose `slim` entrypoints do no wasm work at module evaluation. Idempotent.
 */
export const initEchoHostWasm = (): Promise<void> => {
  initialized ??= Promise.all([
    initializeWasm(automergeWasmUrl),
    // `/slim` exports only the synchronous init, so the module is compiled here, streamed from its URL.
    WebAssembly.compileStreaming(fetch(subductionWasmUrl)).then((module) => initSubductionSync({ module })),
  ]).then(() => undefined);
  return initialized;
};
