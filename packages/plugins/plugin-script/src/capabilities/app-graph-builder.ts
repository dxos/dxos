//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as Position from '@dxos/util/Position';

import { Script } from '#types';

import { ScriptNamespace } from '../namespace.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* Effect.all([
      AppGraphBuilder.createExtension({
        id: 'execute',
        relation: AppNode.companion,
        // Only a script among stored operations has a test panel and invocation logs.
        match: (node) => (Script.isScript(node.data) ? Option.some(node.data) : Option.none()),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: 'execute',
              label: ['script-test.label', { ns: ScriptNamespace.key }],
              icon: 'ph--terminal--regular',
              data: 'execute',
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'logs',
        relation: AppNode.companion,
        match: (node) => (Script.isScript(node.data) ? Option.some(node.data) : Option.none()),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: 'logs',
              label: ['script-logs.label', { ns: ScriptNamespace.key }],
              icon: 'ph--clock-countdown--regular',
              data: 'logs',
            }),
          ]),
      }),
      // The space plugin's properties companion is for objects; a script is an operation, so it gets its own.
      AppGraphBuilder.createExtension({
        id: 'properties',
        relation: AppNode.companion,
        match: (node) => (Script.isScript(node.data) ? Option.some(node.data) : Option.none()),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: 'settings',
              label: ['script-properties.label', { ns: ScriptNamespace.key }],
              icon: 'ph--sliders--regular',
              data: 'settings',
              position: Position.last,
            }),
          ]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
