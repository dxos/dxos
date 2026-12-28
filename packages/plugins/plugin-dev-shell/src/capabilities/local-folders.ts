//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as CodingCapabilities from '@dxos/plugin-coding/CodingCapabilities';

/** The dev server is on the machine that has the folders, and the desktop app reaches them itself. */
export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(CodingCapabilities.LocalFolders, { name: 'dev server' })),
);
