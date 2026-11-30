//
// Copyright 2026 DXOS.org
//

import { transform } from 'esbuild-wasm';
import wasmUrl from 'esbuild-wasm/esbuild.wasm?url';

import { initializeBundler } from '@dxos/edge-compute/bundler';

import * as ModuleRunner from './ModuleRunner.ts';

export { ModuleRunner };
export { SCRIPT_MODULES } from './modules.ts';

/** Transpiles a script module with esbuild's WASM build, which shares its one initialization with the deploy bundler. */
export const transpile: ModuleRunner.Transpile = async (source) => {
  await initializeBundler({ wasmUrl });
  const { code } = await transform(source, { loader: 'ts', format: 'cjs', target: 'es2022' });
  return code;
};
