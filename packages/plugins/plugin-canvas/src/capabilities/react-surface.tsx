//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';

import { CanvasDsl, CanvasProperties } from '#containers';

import { DSL_COMPANION } from '../constants.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'surface.objectProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Drawing.Drawing),
        component: CanvasProperties,
        props: ({ data: { subject } }) => ({ drawing: subject }),
      }),
      Surface.create({
        id: 'companion.dsl',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, DSL_COMPANION),
          AppSurface.companion(AppSurface.Article, Drawing.Drawing),
        ),
        component: CanvasDsl,
        props: ({ role, data: { attendableId, companionTo } }) => ({ role, attendableId, drawing: companionTo }),
      }),
    ]),
  ),
);
