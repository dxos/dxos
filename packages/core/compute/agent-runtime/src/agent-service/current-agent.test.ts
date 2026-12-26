//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { AssistantTestLayer } from '../testing/index.ts';

/** Answers the agent the calling process works for. */
const CurrentAgent = Operation.make({
  meta: { key: DXN.make('com.example.operation.currentAgent'), name: 'Current agent' },
  services: [Process.ManagerService, Database.Service],
  input: Schema.Struct({}),
  output: Schema.Struct({ agent: Schema.NullOr(Schema.String) }),
});

const handlers = OperationHandlerSet.make(
  CurrentAgent.pipe(
    Operation.withHandler(() =>
      Agent.currentAgent.pipe(Effect.map((agent) => ({ agent: Option.getOrNull(Option.map(agent, Obj.getURI)) }))),
    ),
  ),
);

const TestLayer = AssistantTestLayer({
  types: [Agent.Agent, Feed.Feed, Instructions.Instructions],
  operationHandlers: [handlers],
});

/** Runs {@link CurrentAgent} in the conversation of `session`, which stamps its process with that session alone. */
const currentAgentIn = (session: Agent.Session) =>
  Operation.invoke(CurrentAgent, {}).pipe(
    Effect.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(session) })),
  );

describe('Agent.currentAgent', () => {
  it.effect(
    'names the agent whose session the process works for when the process carries no agent annotation',
    Effect.fnUntraced(
      function* ({ expect }) {
        const instructions = yield* Database.add(Instructions.make({ text: '' }));
        const agent = yield* Database.add(Obj.make(Agent.Agent, { name: 'Kai', instructions: Ref.make(instructions) }));
        const feed = yield* Database.add(Feed.make());
        const session = yield* Database.add(
          Agent.makeSession({ feed: Ref.make(feed), remote: false, [Obj.Parent]: agent }),
        );
        const standaloneFeed = yield* Database.add(Feed.make());
        const standalone = yield* Database.add(Agent.makeSession({ feed: Ref.make(standaloneFeed) }));
        yield* Database.flush();

        expect(yield* currentAgentIn(session)).toEqual({ agent: Obj.getURI(agent) });
        expect(yield* currentAgentIn(standalone)).toEqual({ agent: null });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
