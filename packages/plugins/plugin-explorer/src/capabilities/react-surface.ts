//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { ExplorerArticle, NeighborhoodCompanion, SpaceExplorerArticle } from '#containers';
import { Graph } from '#types';

import { SPACE_EXPLORER_NODE_TYPE } from '../constants.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'article',
        // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
        filter: AppSurface.oneOf(
          AppSurface.object(AppSurface.Article, Graph.Graph),
          AppSurface.object(AppSurface.Section, Graph.Graph),
        ),
        component: ExplorerArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'spaceExplorer',
        filter: AppSurface.literal(AppSurface.Article, SPACE_EXPLORER_NODE_TYPE),
        component: SpaceExplorerArticle,
        props: ({ role, data: { attendableId, properties } }) => ({ role, attendableId, db: properties?.space?.db }),
      }),
      // Neighborhood companion offered on any ECHO object; `companionTo` is the active node.
      Surface.create({
        id: 'neighborhood',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'neighborhood'),
          AppSurface.companion(AppSurface.Article),
        ),
        component: NeighborhoodCompanion,
        props: ({ role, data: { companionTo } }) => ({ role, subject: companionTo }),
      }),
    ]),
  ),
);
