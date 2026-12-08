//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';

import { DiscordAgentOperation } from '#types';

import * as DiscordSkill from './DiscordSkill.ts';

EntityId.dangerouslyDisableRandomness();

/** Registers the Discord operations, so search and enable-skills see them; no test runs one. */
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
    'search offers the direct-message operation before the skill is enabled, and an agent may enable it',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = Obj.getURI(yield* Database.add(Feed.make()));

        const hits = yield* Operation.invoke(
          SkillManagerSkill.Operations.Search,
          { query: 'discord direct message' },
          { conversation },
        );
        expect(hits.filter(({ kind }) => kind === 'operation').map(({ key }) => key.replace(/^dxn:/, ''))).toContain(
          'org.dxos.operation.discord.sendDirectMessage',
        );

        const { enabled, rejected } = yield* Operation.invoke(
          SkillManagerSkill.Operations.EnableSkills,
          { keys: [DiscordSkill.key] },
          { conversation },
        );
        expect(rejected).toEqual([]);
        expect(enabled.map(Skill.getKey)).toEqual([DiscordSkill.key]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
