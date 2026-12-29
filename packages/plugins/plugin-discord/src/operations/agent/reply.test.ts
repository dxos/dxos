//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { layerCurrentProcess } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Process from '@dxos/compute/Process';
import { Annotation, Database, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { AccessToken } from '@dxos/link';
import * as AgentChannels from '@dxos/plugin-agent/AgentChannels';
import { Channel } from '@dxos/types';

import { DiscordAgentOperation, DiscordBot, DiscordChannel } from '#types';

import reply from './reply.ts';

/** An agent in Discord through the bot of `applicationId`. */
const addDiscordAgent = Effect.fnUntraced(function* (name: string, applicationId: string) {
  const agent = yield* Database.add(
    Obj.make(Agent.Agent, { name, instructions: Ref.make(Instructions.make({ name, text: '' })) }),
  );
  const token = yield* Database.add(Obj.make(AccessToken.AccessToken, { source: 'discord.com', token: 'x' }));
  const discord = yield* Database.add(
    Channel.make({
      backend: {
        kind: DiscordChannel.BACKEND_KIND,
        config: DiscordChannel.make({ accessToken: Ref.make(token), applicationId }),
      },
    }),
  );
  yield* Database.add(AgentChannels.make({ agent, channels: [discord] }));
  return agent;
});

/** A bot host that records which bot posted. */
const recordingBot = (posters: string[]) =>
  Layer.succeed(DiscordBot.DiscordBotService, {
    act: (bot) =>
      Effect.sync(() => {
        posters.push(bot.applicationId);
        return { channelId: 'thread-1', messageId: 'message-1' };
      }),
    findMembers: () => Effect.succeed([]),
  });

/** The process of `agent`'s turn, or of a caller in none, beside the agent service, of which the handler reads nothing. */
const runningAgent = (agent: Agent.Agent | undefined) =>
  Layer.merge(
    Layer.mock(Agent.Service, {}),
    layerCurrentProcess(
      Annotation.buildDictionary((dictionary) => {
        if (agent) {
          Annotation.setDictionary(dictionary, Process.AgentAnnotation, Obj.getURI(agent));
        }
      }),
    ),
  );

const TestLayer = TestDatabaseLayer({
  types: [
    Agent.Agent,
    Instructions.Instructions,
    AgentChannels.AgentChannels,
    Channel.Channel,
    DiscordChannel.DiscordChannel,
    AccessToken.AccessToken,
  ],
});

describe('Reply', () => {
  it.effect('posts as the running agent when the call names none', () =>
    Effect.gen(function* () {
      const kai = yield* addDiscordAgent('Kai', 'app-kai');
      yield* Database.flush();
      const input = { channel: 'thread-1', text: 'Done.' };
      // The host checks the input against the schema before the handler runs.
      expect(Schema.is(Schema.toType(DiscordAgentOperation.Reply.input))(input)).toBe(true);

      const posters: string[] = [];
      const result = yield* reply
        .handler(input)
        .pipe(Effect.provide(Layer.merge(recordingBot(posters), runningAgent(kai))));
      expect(result).toEqual({ channel: 'thread-1', message: 'message-1' });
      expect(posters).toEqual(['app-kai']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('posts as the agent the call names, not the running one', () =>
    Effect.gen(function* () {
      const kai = yield* addDiscordAgent('Kai', 'app-kai');
      const ada = yield* addDiscordAgent('Ada', 'app-ada');
      yield* Database.flush();

      const posters: string[] = [];
      yield* reply
        .handler({ agent: Ref.make(ada), channel: 'thread-1', text: 'Done.' })
        .pipe(Effect.provide(Layer.merge(recordingBot(posters), runningAgent(kai))));
      expect(posters).toEqual(['app-ada']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('fails when the call names no agent and none is running', () =>
    Effect.gen(function* () {
      const posters: string[] = [];
      const exit = yield* reply
        .handler({ channel: 'thread-1', text: 'Done.' })
        .pipe(Effect.provide(Layer.merge(recordingBot(posters), runningAgent(undefined))), Effect.exit);
      // The handler dies on any failure, so the defect carries the bot error that asks for `agent`.
      expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
        message: 'No agent is running here: pass `agent`.',
      });
      expect(posters).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
