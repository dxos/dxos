//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';

import { StudioOperation } from '#types';

import { generateWithinBudget } from './video-generators.ts';

const handler: Operation.WithHandler<typeof StudioOperation.GenerateClip> = StudioOperation.GenerateClip.pipe(
  Operation.withHandler(generateWithinBudget),
  Operation.opaqueHandler,
);

export default handler;
