//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import { Obj } from '@dxos/echo';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import * as SpaceSchema from '@dxos/plugin-space/SpaceSchema';
import { Channel, DraftMessage, Message, Thread } from '@dxos/types';
import * as Position from '@dxos/util/Position';

import {
  FACTS_COMPANION_VARIANT,
  MEMORY_COMPANION_ID,
  MEMORY_SECTION_ID,
  MEMORY_SECTION_TYPE,
  PIPELINE_COMPANION_ID,
  PIPELINE_COMPANION_VARIANT,
} from '../constants.ts';
import { BrainNamespace } from '../namespace.ts';

/** A chat whose messages are in the space. */
const isChat = (value: unknown): boolean =>
  (Channel.instanceOf(value) && value.backend.kind === Channel.FeedBackendKind) || Obj.instanceOf(Thread.Thread, value);

/** Such a chat, or an email: what a routine reads for facts. */
const isConversation = (value: unknown): boolean =>
  isChat(value) || (Obj.instanceOf(Message.Message, value) && !DraftMessage.instanceOf(value));

/**
 * The memory view in two places: a "Memory" section under each space's settings, and a panel in the deck's context
 * sidebar, where it sits beside a chat so the agent's queries can be watched as it runs them; and beside it the
 * Pipeline panel, the run that filled the memory.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Besides conversations, objects that take comments: the ones with prose, which facts are checked against.
    const commentConfigsAtom = yield* Capability.atom(AppCapabilities.CommentConfig);
    const extensions = yield* Effect.all([
      AppGraphBuilder.createExtension({
        id: 'memorySection',
        url: { key: MEMORY_SECTION_ID, kind: 'singleton', path: [SpaceSchema.SETTINGS_SECTION_ID] },
        match: AppNodeMatcher.whenSpaceSettings,
        connector: (space) =>
          Effect.succeed([
            AppGraphNode.make({
              id: MEMORY_SECTION_ID,
              type: MEMORY_SECTION_TYPE,
              data: MEMORY_SECTION_TYPE,
              properties: {
                label: ['memory-section.label', { ns: BrainNamespace.key }],
                icon: 'ph--brain--regular',
                iconHue: 'emerald',
                draggable: false,
                droppable: false,
                space,
                testId: 'brainPlugin.memorySection',
              },
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'memoryCompanion',
        relation: AppNode.companion,
        match: GraphNodeMatcher.whenRoot,
        connector: () =>
          Effect.succeed([
            AppNode.makeDeckCompanion({
              id: MEMORY_COMPANION_ID,
              label: ['memory-section.label', { ns: BrainNamespace.key }],
              icon: 'ph--brain--regular',
              data: null,
            }),
            AppNode.makeDeckCompanion({
              id: PIPELINE_COMPANION_ID,
              label: ['pipeline-companion.label', { ns: BrainNamespace.key }],
              icon: 'ph--flow-arrow--regular',
              data: null,
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'factsCompanion',
        relation: AppNode.companion,
        match: (node, get) =>
          isConversation(node.data) ||
          (Obj.isObject(node.data) && get(commentConfigsAtom).some(({ id }) => id === Obj.getTypename(node.data)))
            ? Option.some(node)
            : Option.none(),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: FACTS_COMPANION_VARIANT,
              label: ['facts-companion.label', { ns: BrainNamespace.key }],
              icon: 'ph--graph--regular',
              data: FACTS_COMPANION_VARIANT,
              position: Position.last,
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'chatPipelineCompanion',
        relation: AppNode.companion,
        // Not beside an email, which is read as part of its whole mailbox.
        match: (node) => (isChat(node.data) ? Option.some(node) : Option.none()),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: PIPELINE_COMPANION_VARIANT,
              label: ['pipeline-companion.label', { ns: BrainNamespace.key }],
              icon: 'ph--flow-arrow--regular',
              data: PIPELINE_COMPANION_VARIANT,
              position: Position.last,
            }),
          ]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
