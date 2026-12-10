//
// Copyright 2026 DXOS.org
//

import automergeWasmUrl from '@automerge/automerge/automerge.wasm?url';
import { initializeWasm } from '@automerge/automerge/slim';
import subductionWasmUrl from '@automerge/subduction/wasm?url';

import { initSync as initSubductionSync } from './subduction-wasm.js';

const memoizeInit = (init: () => Promise<unknown>): (() => Promise<void>) => {
  let initialized: Promise<void> | undefined;
  return () =>
    (initialized ??= init().then(
      () => undefined,
      (err) => {
        initialized = undefined;
        throw err;
      },
    ));
};

/** Must finish before the realm's first automerge call. */
export const initAutomergeWasm = memoizeInit(() => initializeWasm(automergeWasmUrl));

// `/slim` exports only the synchronous init, so the module is compiled here, streamed from its URL.
const initSubduction = memoizeInit(async () =>
  initSubductionSync({ module: await WebAssembly.compileStreaming(fetch(subductionWasmUrl)) }),
);

export const initEchoHostWasm = async (): Promise<void> => {
  await Promise.all([initAutomergeWasm(), initSubduction()]);
};
