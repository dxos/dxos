//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import wasmUrl from 'esbuild-wasm/esbuild.wasm?url';

import * as Operation from '@dxos/compute/Operation';
import { ConfigService } from '@dxos/config';
import { Database, Entity } from '@dxos/echo';
import { EdgeHttpClientService } from '@dxos/edge-client';
import { initializeBundler } from '@dxos/edge-compute/bundler';
import { Identity } from '@dxos/halo';

import { Script } from '#types';

import { deployScript } from '../../util/index.ts';
import { Deploy } from './definitions.ts';
import { FunctionError } from './errors.ts';

export default Deploy.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ function: fn }) {
      const script = yield* Database.load(fn);
      if (!Script.isScript(script)) {
        return yield* Effect.fail(new FunctionError({ message: 'Function is not a script.' }));
      }
      const identity = Option.getOrUndefined(yield* Identity.getSnapshot);
      if (!identity) {
        return yield* Effect.fail(new FunctionError({ message: 'Identity not available.' }));
      }

      yield* Effect.promise(() => initializeBundler({ wasmUrl }));
      const client = yield* EdgeHttpClientService;
      const result = yield* Effect.promise(() =>
        deployScript({ script, getEdgeHttpClient: () => client, ownerDid: identity.did }),
      );
      if (!result.success) {
        return yield* Effect.fail(result.error ?? new FunctionError({ message: 'Deployment failed.' }));
      }

      const config = yield* ConfigService;
      return {
        function: Entity.getURI(script),
        functionUrl: result.functionId
          ? `${config.values.runtime?.services?.edge?.url ?? ''}/functions/${result.functionId}`
          : undefined,
      };
    }),
  ),
);
