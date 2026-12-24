//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Skill from '@dxos/compute/Skill';
import { Ref } from '@dxos/echo';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';

import { BrainSkill } from '#skills';

import * as ConversationRoutine from '../ConversationRoutine.ts';

/** Gives an assistant working in a chat that is read for facts the tools to look them up. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(AssistantCapabilities.SubjectContext, {
      appliesTo: ConversationRoutine.isChat,
      getBindings: Effect.fnUntraced(function* ({ subject, chat }) {
        return ConversationRoutine.isChat(subject) && (yield* ConversationRoutine.isEnabledFor(subject, chat))
          ? { skills: [Ref.fromURI(Skill.registryURI(BrainSkill.key))] }
          : {};
      }),
    });
  }),
);
