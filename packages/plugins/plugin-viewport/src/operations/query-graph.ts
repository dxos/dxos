//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { ViewportOperation, ViewportService } from '#types';

const handler: Operation.WithHandler<typeof ViewportOperation.QueryGraph> = ViewportOperation.QueryGraph.pipe(
  Operation.withHandler(
    Effect.fn(function* (query) {
      const viewport = yield* ViewportService.ViewportService;
      return yield* viewport.queryGraph(query);
    }),
  ),
);

export default handler;
