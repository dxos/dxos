//
// Copyright 2025 DXOS.org
//

import * as ts from '@typescript/typescript6';
import * as Effect from 'effect/Effect';
import wasmUrl from 'esbuild-wasm/esbuild.wasm?url';

import * as Capability from '@dxos/app-framework/Capability';
import { initializeBundler } from '@dxos/edge-compute/bundler';
import { trim } from '@dxos/util';

import { ScriptCapabilities } from '#types';

import { Compiler } from '../compiler/index.ts';
import { CompilerError } from './errors.ts';

export default Capability.makeModule(() =>
  Effect.gen(function* () {
    yield* Effect.tryPromise({
      try: () => initializeBundler({ wasmUrl }),
      catch: (error) => new CompilerError({ message: 'Failed to initialize bundler.', cause: error }),
    });

    const compiler = new Compiler({
      target: ts.ScriptTarget.ES2022,
      lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
      skipLibCheck: true,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
      esModuleInterop: true,
    });

    yield* Effect.tryPromise({
      try: () =>
        compiler.initialize(trim`
        declare module 'https://*';
      `),
      catch: (error) => new CompilerError({ message: 'Failed to initialize compiler.', cause: error }),
    });

    return Capability.contribute(ScriptCapabilities.Compiler, compiler);
  }),
);
