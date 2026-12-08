//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { AiContext } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';

import { DiscordAgentOperation } from '#types';

import * as DiscordSkill from './DiscordSkill.ts';

EntityId.dangerouslyDisableRandomness();

/** Registers the Discord operations, so search sees them; no test runs one. */
const notRun = () => Effect.die(new Error('not run in this test'));
const handlers = OperationHandlerSet.make(
  DiscordAgentOperation.Reply.pipe(Operation.withHandler(notRun)),
  DiscordAgentOperation.DirectMessage.pipe(Operation.withHandler(notRun)),
  DiscordAgentOperation.React.pipe(Operation.withHandler(notRun)),
);

const TestLayer = AssistantTestLayer({
  operationHandlers: [SkillManagerSkill.Handlers, handlers],
  types: [Feed.Feed, Skill.Skill],
  skills: [DiscordSkill.make()],
  disableLlmMemoization: true,
});

describe('DiscordSkill', () => {
  it.effect(
    "search lists the direct-message operation as enabled in a conversation that binds the skill, as a channel's chat does",
    Effect.fnUntraced(
      function* (_) {
        const feed = yield* Database.add(Feed.make());
        const runtime = yield* Effect.context<Database.Service>();
        const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
        // As plugin-agent's `ensureChannelChat` binds a channel's skills into its chat.
        yield* Effect.promise(() => binder.bind({ skills: [Ref.fromURI(Skill.registryURI(DiscordSkill.key))] }));

        const hits = yield* Operation.invoke(
          SkillManagerSkill.Operations.Search,
          { query: 'discord direct message' },
          { conversation: Obj.getURI(feed) },
        );
        const directMessage = hits.find(
          ({ kind, key }) =>
            kind === 'operation' && key.replace(/^dxn:/, '') === 'org.dxos.operation.discord.sendDirectMessage',
        );
        expect(directMessage).toEqual(expect.objectContaining({ skill: DiscordSkill.key, enabled: true }));
      },
      Effect.scoped,
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
