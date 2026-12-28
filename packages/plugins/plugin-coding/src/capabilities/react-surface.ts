//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Agent from '@dxos/compute/Agent';

import { SessionProperties } from '#containers';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'sessionProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Agent.Session),
        component: ToolkitHooks.unlessReadOnly(SessionProperties),
        props: ({ data: { subject } }) => ({ subject }),
      }),
    ]),
  ),
);
