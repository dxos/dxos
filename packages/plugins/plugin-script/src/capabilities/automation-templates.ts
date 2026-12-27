//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';

import { MAILBOX_PIPELINE_TEMPLATES } from '../routine-templates/index.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return MAILBOX_PIPELINE_TEMPLATES.map((template) => Capability.contribute(RoutineCapabilities.Template, template));
  }),
);
