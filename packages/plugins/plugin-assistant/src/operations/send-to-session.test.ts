//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { ContentBlock, Message } from '@dxos/types';

import { AssistantOperationHandlerSet } from '#operations';
import { AssistantOperation } from '#types';

EntityId.dangerouslyDisableRandomness();

const say = (sender: 'user' | 'assistant', text: string) =>
  Message.make({ sender: { role: sender }, blocks: [ContentBlock.Text.make({ text })] });

/** An agent that repeats what it is told, or says nothing to `silence`, in place of a model's turn. */
const repeatPrompt: Operation.WithHandler<typeof AssistantOperation.RunPromptInChat> =
  AssistantOperation.RunPromptInChat.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ chat, prompt, disposition, wait }) {
        const db = chat && Obj.getDatabase(chat);
        if (!db || !wait) {
          return yield* Effect.die(new Error('Not waited for.'));
        }
        yield* Database.load(chat.feed).pipe(
          Effect.flatMap((feed) =>
            Feed.append(feed, [
              say('user', prompt),
              ...(prompt === 'silence' ? [] : [say('assistant', `${disposition ?? 'user'}: ${prompt}`)]),
            ]),
          ),
          Effect.provide(Database.layer(db)),
        );
      }),
    ),
  );

const TestLayer = AssistantTestLayer({
  operationHandlers: OperationHandlerSet.merge(OperationHandlerSet.make(repeatPrompt), AssistantOperationHandlerSet),
  types: [Agent.Session, Feed.Feed, Message.Message],
  extraServices: Layer.sync(Capability.Service, () => {
    const registry = AtomRegistry.make();
    const manager = CapabilityManager.make({ registry });
    manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: registry });
    return manager;
  }),
});

const makeChat = Effect.gen(function* () {
  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
  yield* Database.flush();
  return chat;
});

describe('SendToSession', () => {
  it.effect(
    'returns the answer to each prompt, and none for a turn that says nothing',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { id: session } = yield* makeChat;
        const send = (prompt: string, event?: boolean) =>
          Operation.invoke(AssistantOperation.SendToSession, { session, prompt, event });
        expect(yield* send('first')).toEqual({ answer: 'user: first' });
        expect(yield* send('second', true)).toEqual({ answer: 'synthetic: second' });
        // Not the answer to an earlier prompt.
        expect((yield* send('silence')).answer).toBeUndefined();
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'fails for an id that names no chat',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        for (const session of ['nonsense', chat.feed.target?.id ?? '']) {
          const result = yield* Effect.exit(
            Operation.invoke(AssistantOperation.SendToSession, { session, prompt: 'hello' }),
          );
          expect(String(result)).toContain('No such chat');
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
