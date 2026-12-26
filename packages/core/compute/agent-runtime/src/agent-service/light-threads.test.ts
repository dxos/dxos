//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, Lanes, Supervisor, TrajectoryStore } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type Database, type Feed } from '@dxos/echo';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer, makeScriptedTenant } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

/** Held open by the test, so the first turn is still running when the next prompt arrives. */
const Gate = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.lightGate'),
    name: 'Gate',
    description: 'Runs until the test releases it.',
  },
  input: Schema.Struct({ label: Schema.String }),
  output: Schema.String,
});

let gateStarted: Deferred.Deferred<void> | undefined;
let gateRelease: Deferred.Deferred<void> | undefined;
/** Set when a `stoppable` gate was interrupted. */
let gateStopped = false;

const handlers = OperationHandlerSet.make(
  Gate.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ label }) {
        if (gateStarted && gateRelease) {
          yield* Deferred.succeed(gateStarted, undefined);
          const released = Deferred.await(gateRelease);
          yield* label === 'stoppable'
            ? released.pipe(Effect.onInterrupt(() => Effect.sync(() => (gateStopped = true))))
            : Effect.uninterruptible(released);
        }
        return `${label}: released`;
      }),
    ),
  ),
);

const GateSkill = Skill.make({
  key: 'org.dxos.skill.lightGate',
  name: 'Gate',
  tools: Skill.toolDefinitions({ operations: [Gate] }),
});

/** Requests the model saw, in call order. */
const requests: ScriptedLanguageModel.ScriptedRequest[] = [];

const afterTool = (request: ScriptedLanguageModel.ScriptedRequest) => request.prompt.content.at(-1)?.role === 'tool';

/**
 * The first prompt parks in the gate; a light thread answers its own prompt, or waits on the first thread when its
 * prompt says so.
 */
const script = (request: ScriptedLanguageModel.ScriptedRequest) => {
  requests.push(request);
  const inLightThread = request.text.includes('You are thread');
  if (inLightThread) {
    if (request.text.includes('translate') && !afterTool(request)) {
      const [, sibling] = /<thread id="([^"]+)"/.exec(request.text) ?? [];
      return { parts: [toolCall('thread_wait', { thread: sibling })] };
    }
    return { parts: [text(afterTool(request) ? 'La mer est vaste.' : '391.')] };
  }
  return {
    parts: [afterTool(request) ? text('The sea is wide.') : toolCall(Skill.toolName(Gate), { label: 'poem' })],
  };
};

/** Requests the delegation test's model saw, in call order. */
const delegationRequests: ScriptedLanguageModel.ScriptedRequest[] = [];

/**
 * The main turn delegates one task per library, waits for each subagent in turn, then compares; a subagent answers its
 * task at once.
 */
const delegationScript = (request: ScriptedLanguageModel.ScriptedRequest) => {
  delegationRequests.push(request);
  // A subagent never sees the conversation that delegated to it.
  if (!request.text.includes('Compare libraries')) {
    return { parts: [text(request.text.includes('Describe library alpha') ? 'Alpha is fast.' : 'Beta is small.')] };
  }
  // `text` holds only text parts; tool results are in the prompt, where their quotes are escaped.
  const prompt = JSON.stringify(request.prompt.content);
  const started = (purpose: string) =>
    new RegExp(`Started subagent thread ([\\w@-]+) \\(\\\\*"${purpose}`).exec(prompt)?.[1];
  const alpha = started('Alpha');
  const beta = started('Beta');
  if (alpha === undefined || beta === undefined) {
    return {
      parts: [
        toolCall('thread_delegate', { task: 'Describe library alpha.', purpose: 'Alpha' }),
        toolCall('thread_delegate', { task: 'Describe library beta.', purpose: 'Beta' }),
      ],
    };
  }
  if (!prompt.includes('Alpha is fast.')) {
    return { parts: [toolCall('thread_wait', { thread: alpha })] };
  }
  if (!prompt.includes('Beta is small.')) {
    return { parts: [toolCall('thread_wait', { thread: beta })] };
  }
  return { parts: [text('Alpha is fast; beta is small.')] };
};

const layer = () =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [GateSkill],
    agent: { threading: () => ({ limit: 3 }) },
    aiService: scriptedAiService(script),
  });

/** Requests the managing tests' model saw, in call order. */
const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];

/**
 * The first prompt parks in the gate, then answers with whether it was handed the second request; the light thread
 * calls `tool` on it once, and then an ordinary tool, which is refused once it handed its request over.
 */
const managingScript =
  (tool: (sibling: string) => ReturnType<typeof toolCall>, { label = 'poem' }: { label?: string } = {}) =>
  (request: ScriptedLanguageModel.ScriptedRequest) => {
    managingRequests.push(request);
    const [, sibling] = /<thread id="([^"]+)"/.exec(request.text) ?? [];
    if (sibling !== undefined && request.text.includes('You are thread')) {
      const results = request.prompt.content.filter((message) => message.role === 'tool').length;
      return {
        parts: [results === 0 ? tool(sibling) : results === 1 ? toolCall(Lanes.THREAD_LIST, {}) : text('Handed over.')],
      };
    }
    const handed = JSON.stringify(request.prompt.content).includes('Another thread hands you its request');
    return {
      parts: [
        handed || JSON.stringify(request.prompt.content).includes(`"name":"${Skill.toolName(Gate)}"`)
          ? text(handed ? 'A short poem.' : 'A long poem.')
          : toolCall(Skill.toolName(Gate), { label }),
      ],
    };
  };

const managingLayer = (
  script: ReturnType<typeof managingScript>,
  extensions: AgentService.Options['extensions'] = undefined,
) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [GateSkill],
    agent: { threading: () => ({ limit: 3 }), extensions },
    aiService: scriptedAiService(script),
  });

/** Starts the poem, then asks for a change to it while the first turn is parked in the gate. */
const askTwice = Effect.gen(function* () {
  managingRequests.length = 0;
  gateStarted = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  gateRelease = release;
  const session = yield* AgentService.createSession({ skills: [GateSkill] });
  yield* session.submitPrompt('Write a poem about the sea.');
  yield* Deferred.await(gateStarted);
  yield* session.submitPrompt('Actually, make the poem short.');
  return { session, release: Deferred.succeed(release, undefined) };
});

const read = <S>(feed: Feed.Feed, reducer: Reducer.Durable<S>) =>
  Effect.map(TrajectoryStore.load(feed, reducer), ({ state }) => state);

/** Polls the thread view until `done` holds. */
const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean) =>
  Effect.gen(function* () {
    const runtime = yield* Effect.context<Database.Service>();
    yield* Effect.promise(async () => {
      await expect
        .poll(() => RuntimeProvider.runPromise(Effect.succeed(runtime))(Effect.map(read(feed, Reducer.thread), done)), {
          timeout: 15_000,
        })
        .toBe(true);
    });
  });

const itemTexts = (view: Reducer.ThreadView, lane: Trajectory.EventId) =>
  view.items
    .filter((item) => item.lane === lane)
    .map((item) => Message.extractText(Message.make({ sender: { role: 'user' }, blocks: [...item.blocks] })))
    .filter((value) => value.length > 0);

/** Requests the fork test's model saw, in call order. */
const forkRequests: ScriptedLanguageModel.ScriptedRequest[] = [];

/** Answers the newest prompt: a colour, an animal or a shape. */
const forkScript = (request: ScriptedLanguageModel.ScriptedRequest) => {
  forkRequests.push(request);
  const last = JSON.stringify(request.prompt.content.filter((message) => message.role === 'user').at(-1));
  return { parts: [text(last.includes('colour') ? 'Blue.' : last.includes('animal') ? 'Cat.' : 'Square.')] };
};

const forkLayer = (threading: boolean) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    agent: threading ? { threading: () => ({ limit: 3 }) } : {},
    aiService: scriptedAiService(forkScript),
  });

const hasText = (view: Reducer.ThreadView, value: string) =>
  view.items.some((item) => item.blocks.some((block) => block._tag === 'text' && block.text === value));

const historyTexts = (messages: readonly Message.Message[]) =>
  messages.map((message) => Message.extractText(message)).filter((value) => value.length > 0);

describe('light threads (scripted)', () => {
  it.effect(
    'a prompt sent while a turn runs is answered in a light thread before that turn ends',
    Effect.fnUntraced(
      function* (_) {
        requests.length = 0;
        gateStarted = yield* Deferred.make<void>();
        gateRelease = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(gateStarted);

        yield* session.submitPrompt('What is 17 times 23?');
        // The light thread finishes while the first turn is still parked in the gate.
        yield* waitFor(session.feed, (view) => view.lanes.length === 2 && view.lanes[1].status === 'done');
        const during = yield* read(session.feed, Reducer.thread);
        expect(during.lanes.map((lane) => [lane.kind, lane.status, lane.overlapped])).toEqual([
          ['turn', 'running', true],
          ['light', 'done', true],
        ]);
        expect(itemTexts(during, during.lanes[1].id)).toEqual(['What is 17 times 23?', '391.']);

        // The light thread saw the first turn's work as another thread's, not as its own history.
        const lightRequest = requests.find((request) => request.text.includes('You are thread'));
        expect(lightRequest?.text).toContain(`<thread id="${during.lanes[0].id}"`);
        expect(lightRequest?.text).toContain('Write a poem about the sea.');

        yield* Deferred.succeed(gateRelease, undefined);
        yield* session.waitForCompletion();

        // Main holds the closure, in merge order: the light thread first, then the turn that ran beside it.
        const history = yield* TrajectoryStore.history(session.feed);
        expect(history.map((message) => Message.extractText(message)).filter((value) => value.length > 0)).toEqual([
          'What is 17 times 23?',
          '391.',
          'Write a poem about the sea.',
          'The sea is wide.',
        ]);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  // Live clock: the waiting tool polls the feed on a timer.
  it.live(
    'a light thread that depends on another waits for it and continues with its result',
    Effect.fnUntraced(
      function* (_) {
        requests.length = 0;
        gateStarted = yield* Deferred.make<void>();
        gateRelease = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(gateStarted);

        yield* session.submitPrompt('Now translate the poem to French.');
        yield* waitFor(session.feed, (view) => view.lanes[1]?.status === 'waiting');
        const waiting = yield* read(session.feed, Reducer.thread);
        expect(waiting.lanes[1].waitingOn).toEqual(waiting.lanes[0].id);

        yield* Deferred.succeed(gateRelease, undefined);
        yield* session.waitForCompletion();

        const view = yield* read(session.feed, Reducer.thread);
        expect(view.lanes.map((lane) => lane.status)).toEqual(['done', 'done']);
        expect(itemTexts(view, view.lanes[1].id).at(-1)).toEqual('La mer est vaste.');
        // The wait returned the first thread's work, poem included.
        const resumed = requests.find((request) => request.text.includes('translate') && afterTool(request));
        expect(JSON.stringify(resumed?.prompt.content.at(-1))).toContain('The sea is wide.');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a prompt addressed to another agent runs in a lane that agent owns, beside the default agent',
    Effect.fnUntraced(
      function* (_) {
        requests.length = 0;
        gateStarted = yield* Deferred.make<void>();
        gateRelease = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [GateSkill] });
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* Deferred.await(gateStarted);

        yield* session.submitPrompt('@claude What is 17 times 23?');
        yield* waitFor(session.feed, (view) => view.lanes.length === 2 && view.lanes[1].status === 'done');
        const during = yield* read(session.feed, Reducer.thread);
        // Every lane is a light thread owned by the agent that runs it.
        expect(during.lanes.map((lane) => [lane.kind, lane.owner.name, lane.status])).toEqual([
          ['light', 'deepseek', 'running'],
          ['light', 'claude', 'done'],
        ]);
        expect(itemTexts(during, during.lanes[1].id).at(-1)).toEqual('391, from claude.');

        yield* Deferred.succeed(gateRelease, undefined);
        yield* session.waitForCompletion();
        const done = yield* read(session.feed, Reducer.thread);
        expect(done.lanes.map((lane) => lane.status)).toEqual(['done', 'done']);
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          operationHandlers: [handlers],
          skills: [GateSkill],
          agent: {
            threading: () => ({
              owner: 'deepseek',
              tenants: [
                {
                  name: 'claude',
                  makeTurnProducer: makeScriptedTenant({
                    name: 'claude',
                    reply: () => ({ text: '391, from claude.' }),
                  }),
                },
              ],
            }),
          },
          aiService: scriptedAiService(script),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  // Live clock: the check that nothing more runs is a wait in real time.
  it.live(
    'agents that address each other in their replies do not prompt each other',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Plan the coffee launch.');
        yield* session.submitPrompt('@claude Scaffold the launch folder.');
        yield* session.waitForCompletion();

        const turns = (events: readonly Trajectory.Event[]) =>
          events.filter((event) => event.payload._tag === 'turnBegin').length;
        const prompts = (events: readonly Trajectory.Event[]) =>
          events.filter((event) => event.payload._tag === 'message' && event.sender.role === 'user').length;
        const settled = yield* TrajectoryStore.read(session.feed);
        expect(turns(settled)).toBe(2);
        expect(prompts(settled)).toBe(2);

        // Each reply names the other agent; neither becomes a prompt, so nothing more runs.
        yield* Effect.sleep('3 seconds');
        const later = yield* TrajectoryStore.read(session.feed);
        expect([turns(later), prompts(later)]).toEqual([2, 2]);
        const view = yield* read(session.feed, Reducer.thread);
        expect(view.lanes.map((lane) => [lane.owner.name, lane.status])).toEqual([
          ['deepseek', 'done'],
          ['claude', 'done'],
        ]);
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          agent: {
            threading: () => ({
              owner: 'deepseek',
              tenants: [
                {
                  name: 'claude',
                  makeTurnProducer: makeScriptedTenant({
                    name: 'claude',
                    reply: () => ({ text: '@deepseek I made the folder; can you check your plan against it?' }),
                  }),
                },
              ],
            }),
          },
          aiService: scriptedAiService(() => ({
            delay: '500 millis',
            parts: [text('Plan drafted. @claude, please confirm the folder matches it.')],
          })),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'the next prompt ends the threads a dead process left open, and keeps what they did',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Name a colour.');
        yield* session.waitForCompletion();

        // What a process that died mid-way leaves: one thread whose turn never ended, one whose turn did.
        const prompt = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: 'Name an animal.' }] });
        const cut = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Cut off' });
        const turn = yield* TrajectoryStore.beginTurn(session.feed, { thread: cut });
        yield* TrajectoryStore.append(session.feed, TrajectoryStore.promptEvents(prompt, turn));
        const unmerged = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Never merged' });
        yield* TrajectoryStore.turn(session.feed, { prompt, thread: unmerged }, () => Effect.void);
        const fork = yield* TrajectoryStore.forkThread(session.feed, {
          from: (yield* read(session.feed, Reducer.prompt)).entries[0].source[0],
        });
        const statuses = (view: Reducer.ThreadView) =>
          [cut, unmerged, fork].map((id) => view.lanes.find((lane) => lane.id === id)?.status);
        expect(statuses(yield* read(session.feed, Reducer.thread))).toEqual(['running', 'running', 'running']);

        yield* session.submitPrompt('Name a shape.');
        yield* session.waitForCompletion();

        // A fork waits for a person, so it is no leftover.
        const view = yield* read(session.feed, Reducer.thread);
        expect(statuses(view)).toEqual(['done', 'done', 'running']);
        // The new prompt did not run beside them.
        expect(view.lanes.at(-1)?.beside ?? []).toEqual([fork]);
        const history = historyTexts(yield* TrajectoryStore.history(session.feed));
        expect(history.filter((value) => value === 'Name an animal.')).toHaveLength(2);
        expect((yield* read(session.feed, Reducer.session)).turns).toEqual([]);
      },
      Effect.provide(forkLayer(true)),
      TestHelpers.provideTestContext,
    ),
  );

  // Off covers a session whose threads were switched off after it opened some.
  for (const threads of [true, false]) {
    it.effect(
      `stopping the session ends the threads it had open, without another prompt (threads ${threads ? 'on' : 'off'})`,
      Effect.fnUntraced(
        function* (_) {
          const session = yield* AgentService.createSession();
          yield* session.submitPrompt('Name a colour.');
          yield* session.waitForCompletion();
          const prompt = Message.make({
            sender: { role: 'user' },
            blocks: [{ _tag: 'text', text: 'Name an animal.' }],
          });
          const open = yield* TrajectoryStore.openLightThread(session.feed, { purpose: 'Cut off' });
          yield* TrajectoryStore.turn(session.feed, { prompt, thread: open }, () => Effect.void);
          const fork = yield* TrajectoryStore.forkThread(session.feed, {
            from: (yield* read(session.feed, Reducer.prompt)).entries[0].source[0],
          });

          yield* session.terminate();

          const { lanes } = yield* read(session.feed, Reducer.thread);
          expect([open, fork].map((id) => lanes.find((lane) => lane.id === id)?.status)).toEqual(['done', 'running']);
        },
        Effect.provide(forkLayer(threads)),
        TestHelpers.provideTestContext,
      ),
    );
  }

  // The gate runs on real time.
  it.live(
    'stopping the session mid-turn leaves no thread running',
    Effect.fnUntraced(
      function* (_) {
        const { session } = yield* askTwice;
        yield* waitFor(session.feed, (view) => view.lanes.some((lane) => lane.kind === 'light'));
        yield* session.terminate();
        const { lanes } = yield* read(session.feed, Reducer.thread);
        expect(lanes.filter((lane) => lane.kind !== 'turn' && lane.status === 'running')).toEqual([]);
      },
      Effect.provide(managingLayer(managingScript(() => toolCall(Lanes.THREAD_LIST, {}), { label: 'stoppable' }))),
      TestHelpers.provideTestContext,
    ),
  );

  // Live clock: the waiting tool polls the feed on a timer.
  it.live(
    'a turn delegates to subagents in background threads, waits for them and answers from their results',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Compare libraries alpha and beta.');
        yield* session.waitForCompletion();

        const view = yield* read(session.feed, Reducer.thread);
        expect(
          view.lanes.map((lane) => [lane.kind, lane.owner.name, lane.purpose, lane.status, lane.backgrounded]),
        ).toEqual([
          ['turn', undefined, undefined, 'done', undefined],
          ['fresh', 'subagent', 'Alpha', 'done', true],
          ['fresh', 'subagent', 'Beta', 'done', true],
        ]);
        const [main, alpha, beta] = view.lanes;
        expect(itemTexts(view, alpha.id)).toEqual(['Describe library alpha.', 'Alpha is fast.']);
        expect(itemTexts(view, beta.id)).toEqual(['Describe library beta.', 'Beta is small.']);
        expect(itemTexts(view, main.id).at(-1)).toEqual('Alpha is fast; beta is small.');

        // A subagent starts with its task alone, and cannot delegate in turn.
        const subagentRequests = delegationRequests.filter((request) => request.text.includes('Describe library'));
        expect(subagentRequests).toHaveLength(2);
        for (const request of subagentRequests) {
          expect(request.text).not.toContain('Compare libraries');
          expect(request.tools).not.toContain('thread_delegate');
        }

        // Only the subagents' answers join main, not their work.
        const history = (yield* TrajectoryStore.history(session.feed))
          .map((message) => Message.extractText(message))
          .filter((value) => value.length > 0);
        expect(history.filter((value) => value.startsWith('Subagent '))).toEqual([
          `Subagent "Alpha" (thread ${alpha.id}) finished:\n\nAlpha is fast.`,
          `Subagent "Beta" (thread ${beta.id}) finished:\n\nBeta is small.`,
        ]);
        expect(history).not.toContain('Describe library alpha.');
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          agent: { threading: () => ({ limit: 3 }) },
          aiService: scriptedAiService(delegationScript),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  for (const when of ['now', 'after'] as const) {
    it.live(
      `a light thread hands an overlapping request to the running thread (${when}) and ends`,
      Effect.fnUntraced(
        function* (_) {
          const { session, release } = yield* askTwice;
          yield* waitFor(session.feed, (view) => view.lanes[1]?.status === 'done');
          yield* release;
          yield* session.waitForCompletion();

          const view = yield* read(session.feed, Reducer.thread);
          const texts = view.lanes.map((lane) => itemTexts(view, lane.id).at(-1));
          // Read now, the first thread answers once with the change in it; read after, it finishes and answers again.
          expect(texts).toEqual(
            when === 'now' ? ['A short poem.', 'Handed over.'] : ['A long poem.', 'Handed over.', 'A short poem.'],
          );
          expect(view.lanes.every((lane) => lane.status === 'done')).toBe(true);
          const taker = managingRequests.find((request) => request.text.includes('Another thread hands you'));
          expect(taker?.text).toContain('Actually, make the poem short.');
          // Having handed its request over, the light thread could call nothing more.
          const refused = managingRequests.find(
            (request) =>
              request.text.includes('You are thread') &&
              afterTool(request) &&
              JSON.stringify(request.prompt.content).includes('has this request now'),
          );
          expect(refused).toBeDefined();
          // The message was answered once: nothing is left waiting.
          expect(view.items.filter((item) => item.status === 'queued')).toEqual([]);
        },
        Effect.provide(
          managingLayer(
            managingScript((thread) =>
              toolCall(Lanes.THREAD_SEND, { thread, message: 'Make it short.', when, finish: true }),
            ),
          ),
        ),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }

  it.live(
    'a thread stops another, whose prompt is not answered again',
    Effect.fnUntraced(
      function* (_) {
        gateStopped = false;
        // The gate is never released: the first turn ends because it was stopped, and its operation with it.
        const { session } = yield* askTwice;
        yield* waitFor(session.feed, (view) => view.lanes[0]?.status === 'done');
        yield* Effect.promise(() => expect.poll(() => gateStopped, { timeout: 5_000 }).toBe(true));
        yield* session.waitForCompletion();
        const view = yield* read(session.feed, Reducer.thread);
        expect(view.lanes.map((lane) => lane.status)).toEqual(['done', 'done']);
        expect(itemTexts(view, view.lanes[0].id)).not.toContain('A long poem.');
        expect(view.items.filter((item) => item.status === 'queued')).toEqual([]);
      },
      Effect.provide(
        managingLayer(managingScript((thread) => toolCall(Lanes.THREAD_STOP, { thread }), { label: 'stoppable' })),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a supervisor in a light thread hands an overlapping request over before any work starts',
    Effect.fnUntraced(
      function* (_) {
        const { session, release } = yield* askTwice;
        yield* waitFor(session.feed, (view) => view.lanes[1]?.status === 'done');
        yield* release;
        yield* session.waitForCompletion();
        const view = yield* read(session.feed, Reducer.thread);
        expect(view.lanes).toHaveLength(2);
        expect(itemTexts(view, view.lanes[0].id).at(-1)).toEqual('A short poem.');
        // Each lane is told its mode, although the turn that began before it was in the same one.
        for (const lane of view.lanes) {
          expect(itemTexts(view, lane.id).filter((value) => value.startsWith('Mode: supervisor'))).toHaveLength(1);
        }
      },
      Effect.provide(
        managingLayer(
          (request) => {
            const planned = JSON.stringify(request.prompt.content).includes('Mode: worker');
            const light = request.text.includes('You are thread');
            return light || planned
              ? managingScript((thread) =>
                  toolCall(Lanes.THREAD_SEND, { thread, message: 'Make it short.', finish: true }),
                )(request)
              : { parts: [toolCall(Supervisor.START_WORK, {})] };
          },
          () => ({ steps: true, supervisor: true }),
        ),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  for (const threading of [true, false]) {
    it.effect(
      `a fork at a past answer sees main up to it, runs its own prompts and stays apart until merged (threads ${threading ? 'on' : 'off'})`,
      Effect.fnUntraced(
        function* (_) {
          forkRequests.length = 0;
          const session = yield* AgentService.createSession();
          yield* session.submitPrompt('Name a colour.');
          yield* waitFor(session.feed, (view) => hasText(view, 'Blue.'));
          yield* session.submitPrompt('Name an animal.');
          yield* waitFor(session.feed, (view) => hasText(view, 'Cat.'));

          const before = yield* read(session.feed, Reducer.thread);
          const blue = before.items.find((item) =>
            item.blocks.some((block) => block._tag === 'text' && block.text === 'Blue.'),
          );
          if (blue === undefined) {
            return yield* Effect.die(new Error('the first answer is missing'));
          }
          const fork = yield* TrajectoryStore.forkThread(session.feed, { from: blue.id, purpose: 'Shapes' });
          yield* session.submitPrompt('Name a shape.', { thread: fork });
          yield* waitFor(
            session.feed,
            (view) => view.lanes.find((lane) => lane.id === fork)?.status === 'done' && hasText(view, 'Square.'),
          );
          yield* session.waitForCompletion();

          // The fork saw main up to the answer it forks at, and nothing after it.
          const forked = JSON.stringify(forkRequests.at(-1)?.prompt.content);
          expect(forked).toContain('Name a colour.');
          expect(forked).toContain('Blue.');
          expect(forked).not.toContain('Name an animal.');
          expect(forked).toContain('Name a shape.');

          // The fork rests between prompts, and nothing of it is on main.
          const view = yield* read(session.feed, Reducer.thread);
          const lane = view.lanes.find((lane) => lane.id === fork);
          expect([lane?.kind, lane?.status, lane?.purpose]).toEqual(['fork', 'done', 'Shapes']);
          expect(itemTexts(view, fork)).toEqual(['Name a shape.', 'Square.']);
          expect(historyTexts(yield* TrajectoryStore.history(session.feed))).toEqual([
            'Name a colour.',
            'Blue.',
            'Name an animal.',
            'Cat.',
          ]);

          // A person merges it: main gets the fork's conclusion, not its work.
          yield* TrajectoryStore.mergeFork(session.feed, fork);
          const merged = historyTexts(yield* TrajectoryStore.history(session.feed));
          expect(merged.slice(0, 4)).toEqual(['Name a colour.', 'Blue.', 'Name an animal.', 'Cat.']);
          expect(merged.at(-1)).toContain('Square.');
          expect(merged).not.toContain('Name a shape.');
          // The chat shows the merge on main as one message, the fork's conclusion.
          const shown = yield* read(session.feed, Reducer.thread);
          const conclusion = shown.items.at(-1);
          expect([
            conclusion?.lane,
            conclusion?.blocks.some((block) => block._tag === 'text' && block.text.includes('Square.')),
          ]).toEqual([undefined, true]);
        },
        Effect.provide(forkLayer(threading)),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }
});
