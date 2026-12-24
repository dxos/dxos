//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { DebugOperation } from '#types';

const handler: Operation.WithHandler<typeof DebugOperation.Uppercase> = DebugOperation.Uppercase.pipe(
  Operation.withHandler(({ text }) => Effect.succeed({ replace: text.toUpperCase() })),
);

export default handler;
