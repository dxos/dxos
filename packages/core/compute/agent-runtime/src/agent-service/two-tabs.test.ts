//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { afterEach, expect, vi } from 'vitest';

import { Provider } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, TrajectoryStore } from '@dxos/assistant';
import { ProcessManager, RemoteTraceMonitor, UnifiedProcessManager, Verifier } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import { type Database, type Feed } from '@dxos/echo';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

/** Holds the first turn open, so the other tab starts while it runs. */
const Gate = Operation.make({
  meta: { key: DXN.make('com.example.operation.tabGate'), name: 'Gate', description: 'Runs until released.' },
  input: Schema.Struct({}),
  output: Schema.String,
});

let started: Deferred.Deferred<void> | undefined;
let release: Deferred.Deferred<void> | undefined;

const handlers = OperationHandlerSet.make(
  Gate.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* () {
        if (started && release) {
          yield* Deferred.succeed(started, undefined);
          yield* Deferred.await(release);
        }
        return 'released';
      }),
    ),
  ),
);

const GateSkill = Skill.make({
  key: 'org.dxos.skill.tabGate',
  name: 'Gate',
  tools: Skill.toolDefinitions({ operations: [Gate] }),
});

const script = (request: ScriptedLanguageModel.ScriptedRequest) => {
  const last = JSON.stringify(request.prompt.content.filter((message) => message.role === 'user').at(-1));
  const afterTool = request.prompt.content.at(-1)?.role === 'tool';
  return {
    parts: [
      last.includes('poem') && !afterTool ? toolCall(Skill.toolName(Gate), {}) : text(afterTool ? 'A poem.' : '391.'),
    ],
  };
};

const agent: AgentService.Options = {
  threading: () => ({ limit: 3 }),
  defaultModel: DXN.make('com.anthropic.model.claude-opus-5.default'),
  provider: Provider.edge.id,
};

const layer = (options: AgentService.Options = agent) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [GateSkill],
    agent: options,
    aiService: scriptedAiService(script),
  });

/** The agent service of a second tab: its own process manager over the storage and the feeds the first one uses. */
const openTabWith = (options: AgentService.Options) =>
  Effect.map(
    Layer.build(
      AgentService.layer(options).pipe(
        // Built anew: the first tab's own would come from the memo map.
        Layer.provide(Layer.fresh(UnifiedProcessManager.layer)),
        Layer.provide(RemoteTraceMonitor.layerNoop),
        Layer.provide(ProcessManager.layer().pipe(Layer.provide(Verifier.layer()))),
      ),
    ),
    (context) => Context.get(context, Agent.Service),
  );
const openTab = openTabWith(agent);

/** Begins a turn in a fork of the first message and does not end it, as a tab does that dies in it. */
const beginForkTurn = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const [message] = yield* TrajectoryStore.messages(feed);
  const fork = yield* TrajectoryStore.openChatThread(feed, { message });
  yield* TrajectoryStore.beginTurn(feed, { thread: fork });
});

/** As {@link beginForkTurn}, and one on main. */
const beginMainAndForkTurns = Effect.fnUntraced(function* (feed: Feed.Feed) {
  yield* beginForkTurn(feed);
  yield* TrajectoryStore.beginTurn(feed);
});

/** What the feed says was taken up, opened and answered. */
const taken = (feed: Feed.Feed) =>
  Effect.gen(function* () {
    const events = yield* TrajectoryStore.read(feed);
    const { state } = yield* TrajectoryStore.load(feed, Reducer.thread);
    const { state: open } = yield* TrajectoryStore.load(feed, Reducer.session);
    return {
      openTurns: open.turns.length,
      turns: events.filter(({ payload }) => payload._tag === 'turnBegin').length,
      prompts: events.filter(({ payload, sender }) => payload._tag === 'message' && sender.role === 'user').length,
      consumed: events.flatMap(({ payload }) => (payload._tag === 'promptConsume' ? [payload.message] : [])),
      answers: events.flatMap(({ payload, sender }) =>
        payload._tag === 'message' && sender.role === 'assistant'
          ? payload.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : []))
          : [],
      ),
      threads: events.filter(({ payload }) => payload._tag === 'threadOpen').length,
      interrupted: events.filter(({ payload }) => payload._tag === 'turnEnd' && payload.error === 'interrupted').length,
      running: state.lanes.filter(({ status }) => status === 'running' || status === 'waiting').length,
    };
  });

type Taken = Effect.Success<ReturnType<typeof taken>>;

const waitFor = (feed: Feed.Feed, done: (state: Taken) => boolean) =>
  Effect.gen(function* () {
    const runtime = yield* Effect.context<Database.Service>();
    yield* Effect.promise(async () => {
      await expect
        .poll(() => RuntimeProvider.runPromise(Effect.succeed(runtime))(Effect.map(taken(feed), done)), {
          timeout: 15_000,
        })
        .toBe(true);
    });
  });

describe('a chat open in two tabs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.live(
    'answers each prompt once, and the other tab goes on when the first is gone',
    Effect.fnUntraced(
      function* (_) {
        started = yield* Deferred.make<void>();
        release = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(started);

        // The second tab starts and revives the process the first one is running.
        const other = yield* openTab;
        yield* other.hydrate();
        yield* session.submitPrompt('What is 17 times 23?');
        yield* waitFor(session.feed, ({ consumed }) => new Set(consumed).size === 2);
        // Sent from the second tab while the first runs the chat.
        yield* other.sendEvent({ content: 'What is 23 times 17?', target: { kind: 'session', session: session.chat } });
        yield* waitFor(session.feed, ({ consumed }) => new Set(consumed).size === 3);

        yield* Deferred.succeed(release, undefined);
        yield* session.waitForCompletion();
        yield* other.waitForCompletion(session.chat);
        const both = yield* taken(session.feed);
        expect(both).toMatchObject({ prompts: 3, threads: 2, interrupted: 0 });
        expect(both.consumed).toHaveLength(3);

        // With the first tab gone, the second one runs the chat.
        yield* (yield* ProcessManager.ProcessManagerService).shutdown();
        yield* other.sendEvent(
          { content: 'What is 17 times 23, again?', target: { kind: 'session', session: session.chat } },
          { wait: true },
        );
        const after = yield* taken(session.feed);
        expect(after.consumed).toHaveLength(4);
      },
      // The second tab closes before the storage it shares.
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  for (const [title, revivedFirst] of [
    ['that has the chat open too', true],
    ['that started before the chat existed', false],
  ] as const) {
    it.live(
      `a tab that closes while it answers leaves the rest to the one ${title}`,
      Effect.fnUntraced(
        function* (_) {
          started = undefined;
          release = undefined;
          const early = revivedFirst ? undefined : yield* openTab;
          yield* early?.hydrate() ?? Effect.void;
          const session = yield* AgentService.createSession({ skills: [GateSkill] });
          const other = early ?? (yield* openTab);
          if (revivedFirst) {
            yield* other.hydrate();
          }
          yield* session.submitPrompt('What is 17 times 23?');
          yield* session.waitForCompletion();

          started = yield* Deferred.make<void>();
          release = yield* Deferred.make<void>();
          yield* session.submitPrompt('Write a poem about the sea.');
          yield* Deferred.await(started);
          // The turn is cut off in the middle of its tool, as when its tab closes.
          yield* (yield* ProcessManager.ProcessManagerService).shutdown();
          yield* Deferred.succeed(release, undefined);

          // Nobody touches the other tab: it goes on by itself.
          yield* waitFor(session.feed, ({ answers }) => answers.includes('A poem.'));
          yield* other.waitForCompletion(session.chat);
          const state = yield* taken(session.feed);
          expect(state.answers).toEqual(['391.', 'A poem.']);
          expect(state).toMatchObject({ prompts: 2, threads: 0, interrupted: 1 });
        },
        Effect.scoped,
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 40_000 },
    );
  }

  for (const [title, stopHere] of [
    ['the tab that runs it', true],
    ['the other tab', false],
  ] as const) {
    it.live(
      `a stop in ${title} ends every thread, and no tab goes on with them`,
      Effect.fnUntraced(
        function* (_) {
          started = yield* Deferred.make<void>();
          release = yield* Deferred.make<void>();
          // As each tab does when it starts.
          yield* (yield* Agent.Service).hydrate();
          const session = yield* AgentService.createSession({ skills: [GateSkill] });
          yield* session.submitPrompt('Write a poem about the sea.');
          yield* Deferred.await(started);
          const other = yield* openTab;
          yield* other.hydrate();
          // A light thread that is held as well.
          yield* session.submitPrompt('Write a poem about the hills.');
          yield* waitFor(session.feed, ({ consumed }) => consumed.length === 2);

          yield* stopHere ? session.terminate() : other.terminate(session.chat);
          yield* waitFor(session.feed, ({ running }) => running === 0);
          yield* Deferred.succeed(release, undefined);

          // Only the next prompt gets a turn: the two that were stopped had theirs.
          yield* other.sendEvent(
            { content: 'What is 17 times 23?', target: { kind: 'session', session: session.chat } },
            { wait: true },
          );
          const state = yield* taken(session.feed);
          expect(state).toMatchObject({ turns: 3, running: 0 });
          expect(state.answers.at(-1)).toBe('391.');
        },
        Effect.scoped,
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 40_000 },
    );
  }

  it.live(
    'threads a tab that died left open end when the chat is opened again, with no new prompt',
    Effect.fnUntraced(
      function* (_) {
        started = yield* Deferred.make<void>();
        release = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(started);
        // What a tab that died left besides: a thread cut off in its turn, one that never began, and a turn on main.
        const cut = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Cut off' });
        yield* TrajectoryStore.beginTurn(session.feed, { thread: cut });
        yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Never began' });
        yield* TrajectoryStore.beginTurn(session.feed);
        expect(yield* taken(session.feed)).toMatchObject({ running: 4 });

        yield* (yield* ProcessManager.ProcessManagerService).shutdown();
        yield* Deferred.succeed(release, undefined);
        const reloaded = yield* openTab;
        yield* reloaded.hydrate();
        // Nothing runs either between the end of the turn that was cut off and the one that runs its prompt again.
        yield* waitFor(session.feed, ({ running, answers }) => running === 0 && answers.length > 0);
        expect(yield* taken(session.feed)).toMatchObject({ prompts: 1, answers: ['A poem.'] });
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  for (const [title, locks] of [
    ['with locks', true],
    ['in a browser without them', false],
  ] as const) {
    it.live(
      `a turn that is alive in another tab is not ended, on main, in a fork or in a thread (${title})`,
      Effect.fnUntraced(
        function* (_) {
          if (!locks) {
            vi.stubGlobal('location', { href: 'http://composer.example/' });
            vi.stubGlobal('navigator', {});
          }
          started = yield* Deferred.make<void>();
          release = yield* Deferred.make<void>();
          const session = yield* AgentService.createSession({ skills: [GateSkill] });
          yield* session.submitPrompt('Write a poem about the sea.');
          // From here on the first tab holds the chat's lock, where there is one.
          yield* Deferred.await(started);
          yield* beginMainAndForkTurns(session.feed);
          const thread = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Alive' });
          yield* TrajectoryStore.beginTurn(session.feed, { thread });
          const before = yield* taken(session.feed);
          expect(before.openTurns).toBe(4);

          // Both reviving the process and opening the chat look for dead turns.
          const other = yield* openTab;
          yield* other.hydrate();
          yield* other.open(session.chat);
          // An absence has no event to wait for; without the lock the turns end well within this time.
          yield* Effect.sleep(1_500);
          expect(yield* taken(session.feed)).toEqual(before);

          yield* Deferred.succeed(release, undefined);
          yield* session.waitForCompletion();
          expect((yield* taken(session.feed)).answers).toEqual(['A poem.']);
        },
        Effect.scoped,
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 40_000 },
    );
  }

  for (const [title, options] of [
    ['with parallel threads', agent],
    ['without parallel threads', { ...agent, threading: undefined }],
  ] as const) {
    it.live(
      `dead turns on main and in a fork end when the chat is opened again ${title}`,
      Effect.fnUntraced(
        function* (_) {
          started = undefined;
          release = undefined;
          const session = yield* AgentService.createSession({ skills: [GateSkill] });
          yield* session.submitPrompt('What is 17 times 23?');
          yield* session.waitForCompletion();
          const service = yield* Agent.Service;

          // The chat's process is gone too: nothing is left to revive.
          yield* session.terminate();
          yield* beginMainAndForkTurns(session.feed);
          expect(yield* taken(session.feed)).toMatchObject({ openTurns: 2 });
          yield* service.open(session.chat);
          yield* waitFor(session.feed, ({ openTurns, running }) => openTurns === 0 && running === 0);

          // The process is saved, and is revived in a new tab, where the turn in the fork is all there is to find.
          yield* beginForkTurn(session.feed);
          expect(yield* taken(session.feed)).toMatchObject({ openTurns: 1 });
          yield* (yield* ProcessManager.ProcessManagerService).shutdown();
          const reloaded = yield* openTabWith(options);
          yield* reloaded.hydrate();
          yield* waitFor(session.feed, ({ openTurns, running }) => openTurns === 0 && running === 0);
        },
        Effect.scoped,
        Effect.provide(layer(options)),
        TestHelpers.provideTestContext,
      ),
      { timeout: 40_000 },
    );
  }

  it.live(
    'a stop ends dead turns when no process is left to end them',
    Effect.fnUntraced(
      function* (_) {
        started = undefined;
        release = undefined;
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('What is 17 times 23?');
        yield* session.waitForCompletion();
        yield* beginMainAndForkTurns(session.feed);
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 2 });

        yield* session.terminate();
        yield* waitFor(session.feed, ({ openTurns, running }) => openTurns === 0 && running === 0);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  it.live(
    'dead turns take no slot of the limit and hold up no wait',
    Effect.fnUntraced(
      function* (_) {
        started = undefined;
        release = undefined;
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('What is 17 times 23?');
        yield* session.waitForCompletion();
        // More than the limit of three, begun while the process rests, so only the next prompt can find them.
        for (let count = 0; count < 2; count++) {
          yield* beginMainAndForkTurns(session.feed);
        }
        const dead = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Dead' });
        yield* TrajectoryStore.beginTurn(session.feed, { thread: dead });
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 5 });
        const waiter = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Waits' });
        const wait = yield* TrajectoryStore.waitForThread(session.feed, { turn: waiter, on: dead }).pipe(
          Effect.forkChild({ startImmediately: true }),
        );

        yield* session.submitPrompt('What is 17 times 23?');
        yield* session.waitForCompletion();
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 0, answers: ['391.', '391.'] });
        expect(yield* Fiber.join(wait)).toContain('Dead');
      },
      Effect.scoped,
      // The process outlives its turns, so none is started that would clean up first.
      Effect.provide(layer({ ...agent, resident: true })),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );
});
