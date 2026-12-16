//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { StudioOperation } from '#types';

import { cheapestFirst } from './video-generators.ts';

const handler: Operation.WithHandler<typeof StudioOperation.ListVideoGenerators> =
  StudioOperation.ListVideoGenerators.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ maxPricePerSecond }) {
        const generators = yield* cheapestFirst(maxPricePerSecond);
        return { generators: generators.map(({ id, host, metadata }) => ({ id, host, ...metadata })) };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
