//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { ContentBlock, Message } from '@dxos/types';

import { AgentOperationHandlerSet } from '#operations';
import { ConversationSkill } from '#skills';
import { AgentChannels, EmailOperation, MemoryOperation, RelayOperation } from '#types';

import { REMINDER } from './ensure-reply-sent.ts';

EntityId.dangerouslyDisableRandomness();

const manager = CapabilityManager.make({ registry: AtomRegistry.make() });
manager.contribute({
  module: 'test',
  interface: Capabilities.OperationHandler,
  implementation: AgentOperationHandlerSet,
});

/** A send another plugin owns (as plugin-discord owns its send): registered, but with no handler in this bundle. */
const ForeignSend = Operation.make({
  meta: { key: DXN.make('com.example.operation.channel.send'), name: 'Send' },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.Struct({ thread: Schema.String }),
}).pipe(AgentChannels.channelSend('thread'));

const TestLayer = AssistantTestLayer({
  operationHandlers: AgentOperationHandlerSet,
  types: [Agent.Session, Feed.Feed, Message.Message],
  extraServices: Layer.succeed(Capability.Service, manager),
  disableLlmMemoization: true,
});

describe('EnsureReplySent', () => {
  it.effect(
    'asks a channel conversation to send the text it wrote',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [
            prompt('I work on the inbox.'),
            ...call(MemoryOperation.Remember, 'remember'),
            reply('Nice, good to know.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({ followUp: REMINDER });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent once a send posted in this conversation',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [
            prompt('Hi'),
            ...call(EmailOperation.Send, 'send', { thread: 'thread' }),
            reply('Replied by email.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({});
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent once a relay recorded its delivery in this chat',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: (chat) => [
            prompt('Hi'),
            ...call(RelayOperation.SendMessage, 'send', { delivered: true, via: 'channel', chat: Ref.make(chat) }),
            reply('Sent.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({});
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'still asks when the only send went elsewhere or was not delivered',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [
            prompt('Tell Bob I am late, and let me know.'),
            ...call(EmailOperation.Send, 'email', { thread: 'bob' }),
            ...call(RelayOperation.SendMessage, 'relay', { delivered: false }),
            reply('Told Bob.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({ followUp: REMINDER });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent once a code-mode eval sent a message',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [
            prompt('Hi'),
            ...evalCall('eval-1', [{ operation: MemoryOperation.Remember }, { operation: EmailOperation.Send }]),
            reply('Replied by email.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({});
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'still asks when a code-mode eval sent nothing, or its send failed',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [
            prompt('Hi'),
            ...evalCall('eval-1', [
              { operation: MemoryOperation.Remember },
              { operation: EmailOperation.Send, error: 'Error: mailbox unavailable' },
            ]),
            reply('Replied by email.'),
          ],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({ followUp: REMINDER });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent once a send that only the registry knows (another plugin owns it) posted in this conversation',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        db.registry.add([Operation.serialize(ForeignSend)]);
        for (const messages of [
          () => [prompt('Hi'), ...call(ForeignSend, 'send', { thread: 'thread' }), reply('Sent.')],
          () => [prompt('Hi'), ...evalCall('eval', [{ operation: ForeignSend }]), reply('Sent.')],
        ]) {
          const conversation = yield* setupChat({ channel: true, messages });
          const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
            Effect.provide(conversation),
          );
          expect(output).toEqual({});
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'is silent in a Composer chat, where the text is the reply',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: false,
          messages: () => [prompt('Hi'), reply('Nice to meet you.')],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({});
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'reminds once per request',
    Effect.fnUntraced(
      function* ({ expect }) {
        const conversation = yield* setupChat({
          channel: true,
          messages: () => [prompt('Hi'), reply('Nice to meet you.'), followUp(REMINDER), reply('Nice to meet you.')],
        });
        const output = yield* Operation.invoke(ConversationSkill.EnsureReplySent, {}).pipe(
          Effect.provide(conversation),
        );

        expect(output).toEqual({});
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/** A chat whose feed holds `messages`; with `channel` it mirrors a channel conversation (thread `thread`). */
const setupChat = Effect.fnUntraced(function* ({
  channel,
  messages,
}: {
  channel: boolean;
  messages: (chat: Agent.Session) => Message.Message[];
}) {
  const feed = yield* Database.add(Feed.make());
  const chat = yield* Database.add(
    Agent.makeSession({
      ...(channel ? { [Obj.Meta]: { keys: [AgentChannels.chatKey('channel', 'thread')] } } : {}),
      feed: Ref.make(feed),
    }),
  );
  yield* Feed.append(feed, messages(chat));
  yield* Database.flush();
  return Operation.withInvocationOptions({ conversation: Obj.getURI(feed) });
});

const prompt = (text: string) => Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text }] });

const followUp = (text: string) =>
  Message.make({ sender: { role: 'user' }, blocks: [ContentBlock.Text.make({ text, disposition: 'synthetic' })] });

const reply = (text: string) => Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text }] });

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

/** A code-mode `eval` call whose code ran `invoked`, recorded on its result as code mode records it. */
const evalCall = (
  toolCallId: string,
  invoked: { operation: Operation.Definition.Any; error?: string }[],
): Message.Message[] => [
  Message.make({
    sender: { role: 'assistant' },
    blocks: [{ _tag: 'toolCall', toolCallId, name: 'eval', input: '{"code":"..."}', providerExecuted: false }],
  }),
  Message.make({
    sender: { role: 'tool' },
    blocks: [
      {
        _tag: 'toolResult',
        toolCallId,
        name: 'eval',
        result: 'done',
        providerExecuted: false,
        invocations: invoked.map(({ operation, error }) =>
          error === undefined ? { operationKey: operation.meta.key } : { operationKey: operation.meta.key, error },
        ),
      },
    ],
  }),
];
