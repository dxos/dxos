//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { ThreadWait } from './definitions.ts';

const handler: Operation.WithHandler<typeof ThreadWait> = ThreadWait.pipe(
  Operation.withHandler(({ thread }) =>
    // TODO(dmaretskyi): Wait on the thread once a session runs delegated threads.
    Effect.succeed(`Cannot wait for thread ${thread}: waiting for a thread is not supported yet.`),
  ),
);

export default handler;
