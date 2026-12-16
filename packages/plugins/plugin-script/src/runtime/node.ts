//
// Copyright 2026 DXOS.org
//

import { build } from 'esbuild-wasm';

import * as ModuleRunner from './ModuleRunner.ts';

export { ModuleRunner };
export { SCRIPT_MODULES } from './modules.ts';

/** Transpiles a script module with esbuild's WASM build, which initializes itself under Node with no WASM URL. */
export const transpile: ModuleRunner.Transpile = ModuleRunner.makeTranspile(build);
