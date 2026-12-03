//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import { Obj } from '@dxos/echo';
import * as Position from '@dxos/util/Position';

import { Demo } from '#types';

import { AutocueNamespace } from '../namespace.ts';

/** The companion variant for the player's side panel; shared with its surface binding. */
export const PLAYER_COMPANION_VARIANT = 'player';

/** The player's side panel (chapters, spec, …, behind its own tab bar) is one companion of the Demo plank. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* Effect.all([
      AppGraphBuilder.createExtension({
        id: 'demoCompanion',
        relation: AppNode.companion,
        match: (node) => (Obj.instanceOf(Demo.Demo, node.data) ? Option.some(node.data) : Option.none()),
        connector: (demo) =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: PLAYER_COMPANION_VARIANT,
              label: ['chapters.label', { ns: AutocueNamespace.key }],
              icon: 'ph--list-numbers--regular',
              data: demo,
              // First, so it is the companion the plank opens with.
              position: Position.first,
            }),
          ]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
