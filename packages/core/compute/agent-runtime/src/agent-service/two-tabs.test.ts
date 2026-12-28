//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import { afterEach, expect, vi } from 'vitest';

import { Provider } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, ChatLock, Origins, TrajectoryStore } from '@dxos/assistant';
import { ProcessManager, RemoteTraceMonitor, UnifiedProcessManager, Verifier } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as SqlService from '@dxos/compute/SqlService';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { layerMemory } from '@dxos/sql-sqlite/Platform';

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
    // Where a device keeps which threads it began, as the app's client services do.
    extraServices: SqlService.layerGuarded.pipe(Layer.provide(layerMemory), Layer.orDie),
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

/** One turn at a time, so a prompt sent while one runs stays queued. */
const oneThread: AgentService.Options = { ...agent, threading: undefined };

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

/** Forks `feed` as another device does whose blocks are replicated: this one keeps no record of having begun it. */
const forkElsewhere = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  payload: Trajectory.Event['payload'],
  thread?: Trajectory.ThreadId,
) {
  const [at] = yield* Feed.walk(feed, Filter.type(Trajectory.Event), { branch: thread ?? null, order: 'desc' }).run;
  return yield* Feed.fork(feed, [Trajectory.make({ payload, sender: { role: 'assistant' } })], { at });
});

/** A turn with a queued prompt, one with none, and a light thread with a turn, all of them open on another device. */
const workElsewhere = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const prompt = Trajectory.make({
    payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Asked on the other device.' }] },
    sender: { role: 'user' },
  });
  yield* TrajectoryStore.append(feed, [prompt]);
  const prompted = yield* forkElsewhere(feed, { _tag: 'turnBegin' });
  yield* TrajectoryStore.append(feed, [
    Trajectory.make({
      payload: { _tag: 'promptConsume', message: prompt.id },
      sender: { role: 'assistant' },
      thread: prompted,
    }),
  ]);
  const unprompted = yield* forkElsewhere(feed, { _tag: 'turnBegin' });
  const light = yield* forkElsewhere(feed, { _tag: 'threadOpen', mode: 'light' });
  const inLight = yield* forkElsewhere(feed, { _tag: 'turnBegin', from: { thread: light, event: prompt.id } }, light);
  return { turns: [prompted, unprompted, inLight], light, status: 'running' };
});

/** Which of `work` is still open. */
const stillOpen = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  { turns, light }: Effect.Success<ReturnType<typeof workElsewhere>>,
) {
  const { state: session } = yield* TrajectoryStore.load(feed, Reducer.session);
  const { state: view } = yield* TrajectoryStore.load(feed, Reducer.thread);
  return {
    turns: turns.filter((turn) => session.turns.includes(turn)),
    light,
    status: view.lanes.find(({ id }) => id === light)?.status,
  };
});

/** What the feed says was taken up, opened and answered. */
const taken = (feed: Feed.Feed) =>
  Effect.gen(function* () {
    const events = yield* TrajectoryStore.read(feed);
    const { state } = yield* TrajectoryStore.load(feed, Reducer.thread);
    const { state: open } = yield* TrajectoryStore.load(feed, Reducer.session);
    return {
      openTurns: open.turns.length,
      queued: open.queue.length,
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

/** Waits until the feed says so, looking again whenever it changes. */
const waitFor = (feed: Feed.Feed, done: (state: Taken) => boolean) =>
  Effect.gen(function* () {
    const changed = yield* Queue.sliding<void>(1);
    const events = yield* Feed.query(feed, Filter.type(Trajectory.Event), { branches: 'all' });
    yield* Effect.acquireRelease(
      Effect.sync(() => events.subscribe(() => Queue.offerUnsafe(changed, undefined), { fire: true })),
      (unsubscribe) => Effect.sync(unsubscribe),
    );
    while (!done(yield* taken(feed))) {
      yield* Queue.take(changed);
    }
  }).pipe(Effect.scoped);

/** A chat with one prompt answered. */
const answered = Effect.gen(function* () {
  started = undefined;
  release = undefined;
  const session = yield* AgentService.createSession({ skills: [GateSkill] });
  yield* session.submitPrompt('What is 17 times 23?');
  yield* session.waitForCompletion();
  return session;
});

describe('a chat open in two tabs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.live(
    'answers each prompt once',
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
      },
      // The second tab closes before the storage it shares.
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  it.live(
    'a turn cut off by a closed tab runs again when someone sends to the chat, not by itself',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* answered;
        const other = yield* openTab;
        const ask = other.sendEvent(
          { content: 'What is 17 times 23?', target: { kind: 'session', session: session.chat } },
          { wait: true },
        );
        // So the other tab has a process of the chat too.
        yield* ask;
        started = yield* Deferred.make<void>();
        release = yield* Deferred.make<void>();
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(started);
        // The turn is cut off in the middle of its tool, as when its tab closes.
        yield* (yield* ProcessManager.ProcessManagerService).shutdown();
        yield* Deferred.succeed(release, undefined);

        // The lock is granted in the order it was asked for, so a tab that waited to go on would have done so first.
        yield* ChatLock.exclusive(ChatLock.idOf(session.feed), () => Effect.void, Effect.void);
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 1, answers: ['391.', '391.'] });

        yield* ask;
        const state = yield* taken(session.feed);
        expect([...state.answers].sort()).toEqual(['391.', '391.', '391.', 'A poem.']);
        expect(state).toMatchObject({ prompts: 4, openTurns: 0, interrupted: 1 });
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  it.live(
    'a stop ends every thread of its tab, and no tab goes on with them',
    Effect.fnUntraced(
      function* (_) {
        started = yield* Deferred.make<void>();
        release = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(started);
        const other = yield* openTab;
        yield* other.hydrate();
        // A light thread that is held as well.
        yield* session.submitPrompt('Write a poem about the hills.');
        yield* waitFor(session.feed, ({ consumed }) => consumed.length === 2);

        yield* session.terminate();
        expect(yield* taken(session.feed)).toMatchObject({ running: 0, openTurns: 0 });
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

  for (const [title, locks] of [
    ['waits for the chat', true],
    ['runs beside the other, in a browser without locks', false],
  ] as const) {
    it.live(
      `a stop in a tab that ${title} withdraws its own prompt and nothing of the other tab`,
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
          yield* Deferred.await(started);
          const other = yield* openTabWith(oneThread);
          started = yield* Deferred.make<void>();
          yield* other.sendEvent({
            content: 'Write a poem about the hills.',
            target: { kind: 'session', session: session.chat },
          });
          // Beside the other one it runs a turn of its own; otherwise its prompt stays queued.
          yield* locks ? waitFor(session.feed, ({ prompts }) => prompts === 2) : Deferred.await(started);
          yield* other.terminate(session.chat);
          expect(yield* taken(session.feed)).toMatchObject({ openTurns: 1, turns: locks ? 1 : 2, queued: 0 });

          yield* Deferred.succeed(release, undefined);
          yield* session.waitForCompletion();
          expect(yield* taken(session.feed)).toMatchObject({ openTurns: 0, answers: ['A poem.'] });
        },
        Effect.scoped,
        Effect.provide(layer(oneThread)),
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
          const alive = (yield* TrajectoryStore.load(session.feed, Reducer.session)).state.turns;
          expect(alive).toHaveLength(4);

          // Both reviving the process and opening the chat look for dead turns.
          const other = yield* openTab;
          yield* other.hydrate();
          yield* other.open(session.chat);
          // The step that answers it would end dead turns first.
          yield* other.sendEvent({
            content: 'What is 17 times 23?',
            target: { kind: 'session', session: session.chat },
          });
          yield* waitFor(session.feed, ({ answers }) => answers.includes('391.'));
          const { state } = yield* TrajectoryStore.load(session.feed, Reducer.session);
          expect(alive.filter((turn) => state.turns.includes(turn))).toEqual(alive);
          expect(yield* taken(session.feed)).toMatchObject({ interrupted: 0 });

          yield* Deferred.succeed(release, undefined);
          yield* session.waitForCompletion();
          expect((yield* taken(session.feed)).answers).toContain('A poem.');
        },
        Effect.scoped,
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 40_000 },
    );
  }

  it.live(
    'opening the chat after a reload ends what this device left open, and nothing another device runs',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* answered;
        const work = yield* workElsewhere(session.feed);
        const { db } = yield* Database.Service;
        // Begun last, so what another device runs would have ended before them.
        yield* Effect.gen(function* () {
          yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Dead' });
          yield* TrajectoryStore.beginTurn(session.feed);
        }).pipe(Effect.provide(ServiceBroker.provide({}, SqlService.SqlService)));
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 4 });
        yield* (yield* ProcessManager.ProcessManagerService).shutdown();
        // The page is gone, and with it what it knew.
        Origins.forget(db);

        yield* (yield* openTab).open(session.chat);
        yield* waitFor(
          session.feed,
          ({ openTurns, threads, running }) => openTurns === 3 && threads === 2 && running === 3,
        );
        expect(yield* stillOpen(session.feed, work)).toEqual(work);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  it.live(
    'a prompt here is answered beside what another device runs, and ends none of it',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* answered;
        const work = yield* workElsewhere(session.feed);
        yield* session.submitPrompt('What is 23 times 17?');
        yield* session.waitForCompletion();
        expect(yield* stillOpen(session.feed, work)).toEqual(work);
        expect(yield* taken(session.feed)).toMatchObject({ answers: ['391.', '391.'], interrupted: 0 });
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

  it.live(
    'a stop here ends the turn it cuts off, and nothing another device runs or has queued',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* answered;
        started = yield* Deferred.make<void>();
        release = yield* Deferred.make<void>();
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(started);
        const work = yield* workElsewhere(session.feed);
        yield* TrajectoryStore.append(session.feed, [
          Trajectory.make({
            payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Queued on the other device.' }] },
            sender: { role: 'user' },
          }),
        ]);
        yield* session.terminate();
        expect(yield* stillOpen(session.feed, work)).toEqual(work);
        expect(yield* taken(session.feed)).toMatchObject({ openTurns: 3, queued: 1 });
      },
      Effect.scoped,
      Effect.provide(layer(oneThread)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 40_000 },
  );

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
