//
// Copyright 2026 DXOS.org
//

/**
 * The wasm-bindgen synchronous init for `@automerge/subduction` (web target): instantiates a compiled module. Must
 * complete before any subduction API call in this realm.
 */
export declare const initSync: (input: { module: BufferSource | WebAssembly.Module }) => unknown;
