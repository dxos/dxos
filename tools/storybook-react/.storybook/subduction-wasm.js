//
// Copyright 2026 DXOS.org
//

// Plain JS with a hand-written .d.ts: the package's `/slim` types omit the wasm-bindgen `initSync` its runtime
// re-exports, and `/slim` exports no async init at all.
export { initSync } from '@automerge/subduction/slim';
