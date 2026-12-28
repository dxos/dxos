//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';

import { CodingCapabilities } from '#types';

/** The desktop app runs on the machine that has the folders. */
export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(CodingCapabilities.LocalFolders, { name: 'desktop app' })),
);
