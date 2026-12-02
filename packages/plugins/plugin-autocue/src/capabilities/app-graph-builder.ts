//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import { PLAYER_VIEW_TABS } from '@dxos/autocue/player';
import { Obj } from '@dxos/echo';
import * as Position from '@dxos/util/Position';

import { Demo } from '#types';

import { AutocueNamespace } from '../namespace.ts';

/** The player's side panel views, each a companion of the Demo plank; the variant is the view. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* Effect.all([
      AppGraphBuilder.createExtension({
        id: 'demoCompanions',
        relation: AppNode.companion,
        match: (node) => (Obj.instanceOf(Demo.Demo, node.data) ? Option.some(node.data) : Option.none()),
        connector: (demo) =>
          Effect.succeed(
            PLAYER_VIEW_TABS.map(({ id, icon }, index) =>
              AppNode.makeCompanion({
                variant: id,
                label: [`${id}.label`, { ns: AutocueNamespace.key }],
                icon,
                data: demo,
                // The chapters lead, so they are the companion the plank opens with.
                ...(index === 0 && { position: Position.first }),
              }),
            ),
          ),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
