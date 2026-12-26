//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { AiContext, TrajectoryStore } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Agent from '@dxos/compute/Agent';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Message } from '@dxos/types';

import * as AssistantPlugin from '#meta';

const types = [Agent.Session, Feed.Feed, Message.Message, Skill.Skill];

await Harness.preload({
  plugins: [ClientPlugin.make({ types }), SpacePlugin.make({}), AssistantPlugin.make(), RoutinePlugin.make()],
});

describe('session default skills', () => {
  test(
    'a session created with no skills has the Skill Manager until it is turned off',
    { timeout: 120_000 },
    async ({ expect }) => {
      const requests: (readonly string[])[] = [];
      await using harness = await Harness.createComposerTestApp({
        plugins: [
          ClientPlugin.make({ types }),
          AssistantPlugin.make({
            aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(({ tools }) => {
              requests.push(tools);
              return { parts: [ScriptedLanguageModel.text('Done.')] };
            }),
          }),
          RoutinePlugin.make(),
        ],
      });
      const { defaultSpace } = await EffectEx.runAndForwardErrors(
        initializeIdentity(harness.get(ClientCapabilities.Client)),
      );
      const { db } = defaultSpace;

      // Made as a meeting makes its own: a feed and a session, with no chat defaults bound.
      const feed = db.add(TrajectoryStore.makeFeed());
      const session = db.add(Agent.makeSession({ feed: Ref.make(feed) }));
      const ask = (prompt: string) =>
        harness.runPromise(
          Agent.submitPrompt(session, prompt).pipe(
            Effect.andThen(Agent.waitForCompletion(session)),
            Effect.provide(ServiceBroker.provide({ space: db.spaceId }, Database.Service, Agent.Service)),
          ),
        );

      await ask('Hello.');
      expect(requests).toHaveLength(1);
      expect(requests[0].some((tool) => /enable.?skills/i.test(tool))).toBe(true);

      await EffectEx.runPromise(
        Effect.gen(function* () {
          const runtime = yield* Effect.context<Database.Service>();
          const binder = new AiContext.Binder({ feed, runtime });
          yield* Effect.promise(() =>
            binder.use((binder) => binder.unbind({ skills: [Ref.fromURI(Skill.registryURI(SkillManagerSkill.key))] })),
          );
        }).pipe(Effect.provide(Database.layer(db))),
      );
      await ask('Hello again.');
      expect(requests).toHaveLength(2);
      expect(requests[1].some((tool) => /enable.?skills/i.test(tool))).toBe(false);
    },
  );
});
