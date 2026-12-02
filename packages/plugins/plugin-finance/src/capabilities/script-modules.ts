//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as ScriptCapabilities from '@dxos/plugin-script/ScriptCapabilities';

/** Lets scripts import the bank-mail pipeline stages, so a Script can record bank transfers from a mailbox. */
export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contribute(ScriptCapabilities.Module, {
      specifier: '@dxos/pipeline-bank',
      load: () => import('@dxos/pipeline-bank'),
    }),
  ]),
);
