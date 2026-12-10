//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { ViewportOperation, ViewportService } from '#types';

const handler: Operation.WithHandler<typeof ViewportOperation.ListSurfaces> = ViewportOperation.ListSurfaces.pipe(
  Operation.withHandler(
    Effect.fn(function* (query) {
      const viewport = yield* ViewportService.ViewportService;
      return yield* viewport.visibleSurfaces(query);
    }),
  ),
);

export default handler;
