//
// Copyright 2026 DXOS.org
//

import { beforeEach, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import * as ThreadOperationHandlerSet from '@dxos/plugin-thread/ThreadOperationHandlerSet';
import { Channel, Message } from '@dxos/types';

import { AgentOperationHandlerSet } from '#operations';
import { ConversationSkill } from '#skills';
import { AgentChannels, RelayOperation } from '#types';

import { repliedIn } from './ensure-reply-sent.ts';
import { NOTICE } from './send-failure-notice.ts';
import { makeChannelCapabilities, makeTestChannel, makeTestChannelBackend } from './testing.ts';

EntityId.dangerouslyDisableRandomness();

const backend = makeTestChannelBackend();
const capabilities = makeChannelCapabilities(backend.provider);
capabilities.contribute({
  module: 'test',
  interface: Capabilities.OperationHandler,
  implementation: AgentOperationHandlerSet,
});

const TestLayer = AssistantTestLayer({
  operationHandlers: OperationHandlerSet.merge(AgentOperationHandlerSet, ThreadOperationHandlerSet.handlers),
  types: [Agent.Session, Feed.Feed, Message.Message, Channel.Channel],
  extraServices: Layer.succeed(Capability.Service, capabilities),
  disableLlmMemoization: true,
});

/** This plugin's handlers, and a database whose every read dies, as a registry that cannot be reached. */
const UnreadableRegistryLayer = Layer.merge(Layer.succeed(Capability.Service, capabilities), Database.notAvailable);

describe('SendFailureNotice', () => {
  beforeEach(() => {
    backend.posts.length = 0;
  });

  it.effect(
    'tells a channel conversation its request failed before it replied',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { channel, conversation } = yield* setupChat({ channel: true, messages: () => [prompt('Make a plan.')] });
        yield* Operation.invoke(ConversationSkill.SendFailureNotice, {}).pipe(Effect.provide(conversation));

        expect(backend.posts).toEqual([{ channel: channel.id, thread: 'thread', text: NOTICE }]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'still tells the conversation after a call to an operation neither this bundle nor the registry knows',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { channel, conversation } = yield* setupChat({
          channel: true,
          messages: () => [prompt('Make a plan.'), ...call(Unknown, 'unknown')],
        });
        yield* Operation.invoke(ConversationSkill.SendFailureNotice, {}).pipe(Effect.provide(conversation));

        expect(backend.posts).toEqual([{ channel: channel.id, thread: 'thread', text: NOTICE }]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "leaves the reply unknown when looking up a call's operation fails, so no notice goes out",
    Effect.fnUntraced(function* ({ expect }) {
      const chat = Agent.makeSession({ feed: Ref.make(Feed.make()) });
      const replied = yield* repliedIn(call(Unknown, 'unknown'), chat, 'thread').pipe(
        Effect.provide(UnreadableRegistryLayer),
      );
      expect(replied).toBe('unknown');
    }, TestHelpers.provideTestContext),
  );

  it.effect(
    'is silent when the request already replied in the conversation',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { conversation } = yield* setupChat({
          channel: true,
          messages: (chat) => [
            prompt('Make a plan.'),
            ...call(RelayOperation.SendMessage, 'send', { delivered: true, via: 'channel', chat: Ref.make(chat) }),
          ],
        });
        yield* Operation.invoke(ConversationSkill.SendFailureNotice, {}).pipe(Effect.provide(conversation));

        expect(backend.posts).toEqual([]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent in a chat that mirrors no channel',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { conversation } = yield* setupChat({ channel: false, messages: () => [prompt('Make a plan.')] });
        yield* Operation.invoke(ConversationSkill.SendFailureNotice, {}).pipe(Effect.provide(conversation));

        expect(backend.posts).toEqual([]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/** A chat whose feed holds `messages`; with `channel` it mirrors thread `thread` of a channel on the test backend. */
const setupChat = Effect.fnUntraced(function* ({
  channel: mirrored,
  messages,
}: {
  channel: boolean;
  messages: (chat: Agent.Session) => Message.Message[];
}) {
  const channel = yield* Database.add(makeTestChannel());
  const feed = yield* Database.add(Feed.make());
  const chat = yield* Database.add(
    Agent.makeSession({
      ...(mirrored ? { [Obj.Meta]: { keys: [AgentChannels.chatKey(channel.id, 'thread')] } } : {}),
      feed: Ref.make(feed),
    }),
  );
  yield* Feed.append(feed, messages(chat));
  yield* Database.flush();
  return { channel, conversation: Operation.withInvocationOptions({ conversation: Obj.getURI(feed) }) };
});

/** An operation with no handler here and no registry record. */
const Unknown = Operation.make({
  meta: { key: DXN.make('com.example.operation.unknown'), name: 'Unknown' },
  input: Schema.Struct({}),
  output: Schema.Struct({}),
});

const prompt = (text: string) => Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text }] });

/** A tool call the agent made to `operation`, and its successful result carrying `output`. */
const call = (operation: Operation.Definition.Any, toolCallId: string, output: object = {}) => {
  const name = Skill.toolName(operation);
  return [
    Message.make({
      sender: { role: 'assistant' },
      blocks: [
        {
          _tag: 'toolCall',
          toolCallId,
          name,
          input: '{}',
          providerExecuted: false,
          operationKey: operation.meta.key,
        },
      ],
    }),
    Message.make({
      sender: { role: 'tool' },
      blocks: [{ _tag: 'toolResult', toolCallId, name, result: JSON.stringify(output), providerExecuted: false }],
    }),
  ];
};
