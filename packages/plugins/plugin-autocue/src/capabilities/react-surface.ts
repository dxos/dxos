//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { isPlayerView } from '@dxos/autocue/player';

import { AutocueArticle, AutocueCompanion } from '#containers';
import { Demo } from '#types';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'article.autocue',
        // The plank itself, not one of its companions (which carry a `variant`).
        filter: AppSurface.object(AppSurface.Article, Demo.Demo, (data) => !data.variant),
        component: AutocueArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'companion.autocue',
        filter: AppSurface.allOf(
          AppSurface.object(AppSurface.Article, Demo.Demo, (data) => isPlayerView(data.variant)),
          AppSurface.companion(AppSurface.Article),
        ),
        component: AutocueCompanion,
        props: ({ role, data: { subject, attendableId, variant } }) => ({
          role,
          subject,
          attendableId,
          view: variant,
        }),
      }),
    ]),
  ),
);
