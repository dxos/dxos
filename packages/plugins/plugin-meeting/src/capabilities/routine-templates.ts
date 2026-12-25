//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';

import { meetingTemplates } from '../extraction/templates.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return meetingTemplates.map((template) => Capability.contribute(RoutineCapabilities.Template, template));
  }),
);
