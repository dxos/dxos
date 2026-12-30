//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, TrajectoryStore } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type Database, type Feed } from '@dxos/echo';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

/** Holds every job until all of them run, so what they do next happens at the same moment. */
const Gate = Operation.make({
  meta: { key: DXN.make('com.example.operation.jobGate'), name: 'Gate', description: 'Runs until released.' },
  input: Schema.Struct({ until: Schema.Literals(['opened', 'refused', 'begun']), job: Schema.optional(Schema.String) }),
  output: Schema.String,
});

/** What a job does, one entry a step; the calls of a step are made side by side. */
type Step =
  | { readonly gate: true }
  /** Works on until a thread is told that its wait would never end. */
  | { readonly untilRefused: true }
  /** Works on until that job begins. */
  | { readonly untilBegun: string }
  | { readonly wait: readonly string[] }
  | { readonly delegate: readonly string[] }
  | { readonly send: string };

let plans: Record<string, readonly Step[]> = {};
let gate: Deferred.Deferred<void> | undefined;
/** The thread of each job, which the model of another names. */
const threads = new Map<string, Trajectory.ThreadId>();
/** What each job's tools answered. */
const results = new Map<string, string>();

/** The jobs whose wait was refused, by the start of an answer: a wait also answers with a transcript, which quotes. */
const refusedJobs = () =>
  [...results].filter(([, value]) => /[^\\]"Waiting for thread \S+ would never end/.test(value)).map(([job]) => job);

const handlers = OperationHandlerSet.make(
  Gate.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ until, job = '' }) {
        if (until !== 'opened') {
          yield* Effect.sync(() => (until === 'refused' ? refusedJobs().length > 0 : results.has(job))).pipe(
            Effect.delay('20 millis'),
            Effect.repeat({ until: (done) => done }),
          );
        } else {
          yield* gate ? Deferred.await(gate) : Effect.void;
        }
        return 'released';
      }),
    ),
  ),
);

const GateSkill = Skill.make({
  key: 'org.dxos.skill.jobGate',
  name: 'Gate',
  tools: Skill.toolDefinitions({ operations: [Gate] }),
});

const JOB = /^Job (\w+)/;

/** The job a request is for: the newest prompt that names one. What other threads did is quoted in longer messages. */
const jobOf = ({ prompt }: ScriptedLanguageModel.ScriptedRequest) => {
  const index = prompt.content.findLastIndex(
    ({ role, content }) =>
      role === 'user' &&
      typeof content !== 'string' &&
      content.some((part) => part.type === 'text' && JOB.test(part.text)),
  );
  const [, job = ''] = /"Job (\w+)/.exec(JSON.stringify(prompt.content[index])) ?? [];
  return { job, done: prompt.content.slice(index + 1).filter(({ role }) => role === 'tool') };
};

const script = (request: ScriptedLanguageModel.ScriptedRequest) => {
  const { job, done } = jobOf(request);
  results.set(job, JSON.stringify(done));
  const step = plans[job]?.[done.length];
  if (step === undefined) {
    return { parts: [text(`${job} is done.`)] };
  }
  if ('gate' in step || 'untilRefused' in step) {
    return { parts: [toolCall(Skill.toolName(Gate), { until: 'gate' in step ? 'opened' : 'refused' })] };
  }
  if ('untilBegun' in step) {
    return { parts: [toolCall(Skill.toolName(Gate), { until: 'begun', job: step.untilBegun })] };
  }
  if ('delegate' in step) {
    return { parts: step.delegate.map((name) => toolCall('thread_delegate', { task: `Job ${name}`, purpose: name })) };
  }
  const threadOf = (name: string) =>
    threads.get(name) ??
    new RegExp(`Started subagent thread ([\\w@-]+) \\(\\\\*"${name}`).exec(JSON.stringify(done))?.[1] ??
    'unknown';
  return {
    parts:
      'send' in step
        ? [toolCall('thread_send', { thread: threadOf(step.send), message: 'How far are you?' })]
        : step.wait.map((name) => toolCall('thread_wait', { thread: threadOf(name) })),
  };
};

const layer = () =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [GateSkill],
    agent: { threading: () => ({ limit: 3 }) },
    aiService: scriptedAiService(script),
  });

const view = (feed: Feed.Feed) => Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) => state);

const until = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean) =>
  Effect.gen(function* () {
    const runtime = yield* Effect.context<Database.Service>();
    yield* Effect.promise(async () => {
      await expect
        .poll(() => RuntimeProvider.runPromise(Effect.succeed(runtime))(Effect.map(view(feed), done)), {
          timeout: 15_000,
        })
        .toBe(true);
    });
  });

/** The jobs with a turn, by name, and their threads. */
const started = ({ items }: Reducer.ThreadView) =>
  new Map(
    items.flatMap(({ blocks, lane, status }) => {
      const [first] = blocks;
      const [, job] = (first?._tag === 'text' && JOB.exec(first.text)) || [];
      return job !== undefined && lane !== undefined && status === 'consumed' ? [[job, lane] as const] : [];
    }),
  );

/**
 * Prompts `asked`, lets every job of `gated` reach the gate, opens it, and returns once every thread has ended. A
 * deadlock would hold the threads for 20 minutes, far past the test's own limit.
 */
const run = Effect.fnUntraced(function* (
  jobs: Record<string, readonly Step[]>,
  { asked = Object.keys(jobs), gated = asked }: { asked?: readonly string[]; gated?: readonly string[] } = {},
) {
  plans = jobs;
  threads.clear();
  results.clear();
  const open = yield* Deferred.make<void>();
  gate = open;
  const session = yield* AgentService.createSession({ skills: [GateSkill] });
  for (const [index, job] of asked.entries()) {
    yield* session.submitPrompt(`Job ${job}`);
    // In turn, so each job is where its plan expects it: the first on main, the others in threads.
    if (gated.includes(job)) {
      yield* until(session.feed, (view) => started(view).size > index);
    }
  }
  yield* until(session.feed, (view) => gated.every((job) => started(view).has(job)));
  const opened = yield* view(session.feed);
  for (const { id, purpose } of opened.lanes) {
    if (purpose !== undefined) {
      threads.set(purpose, id);
    }
  }
  for (const [job, lane] of started(opened)) {
    threads.set(job, lane);
  }
  yield* Deferred.succeed(open, undefined);
  yield* session.waitForCompletion();

  const state = yield* view(session.feed);
  expect(state.lanes.map(({ status }) => status)).toEqual(state.lanes.map(() => 'done'));
  expect([...started(state).keys()].toSorted()).toEqual(Object.keys(jobs).toSorted());
  return { state, refused: refusedJobs() };
});

/** A linear congruential generator, so a failing order can be run again. */
const makeRandom = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((state / 2_147_483_648) * below);
  };
};

// Live clock: a waiting thread polls the feed on a timer.
describe('threads never deadlock (scripted)', () => {
  it.live(
    'of two threads that begin to wait for each other at once, one is told so and both end',
    Effect.fnUntraced(
      function* (_) {
        const { refused } = yield* run({
          A: [{ gate: true }],
          B: [{ gate: true }, { wait: ['C'] }],
          C: [{ gate: true }, { wait: ['B'] }],
        });
        expect(refused).toHaveLength(1);
        const [told] = refused;
        expect(results.get(told)).toContain(threads.get(told === 'B' ? 'C' : 'B'));
        expect(results.get(told)).toContain('thread_send');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'of three threads that wait in a circle one gives way, the turn on main included',
    Effect.fnUntraced(
      function* (_) {
        const { refused } = yield* run({
          A: [{ gate: true }, { wait: ['B'] }],
          B: [{ gate: true }, { wait: ['C'] }],
          C: [{ gate: true }, { wait: ['A'] }],
        });
        expect(refused).toHaveLength(1);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'two waits a turn makes side by side hide no circle',
    Effect.fnUntraced(
      function* (_) {
        // Recorded together, the wait for C would hide the one for B for as long as C works. B waits a few steps later,
        // or it would see the one for B before the other hides it.
        const { refused } = yield* run({
          A: [{ gate: true }, { wait: ['B', 'C'] }],
          B: [{ gate: true }, { gate: true }, { gate: true }, { gate: true }, { wait: ['A'] }],
          C: [{ gate: true }, { untilRefused: true }],
        });
        expect(refused).toHaveLength(1);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a subagent that waits for the thread that waits for it does not hold both',
    Effect.fnUntraced(
      function* (_) {
        const { refused } = yield* run(
          {
            Parent: [{ delegate: ['Child'] }, { gate: true }, { wait: ['Child'] }],
            Child: [{ gate: true }, { wait: ['Parent'] }],
          },
          { asked: ['Parent'], gated: ['Parent', 'Child'] },
        );
        expect(refused).toHaveLength(1);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a thread that asks a waiting thread something and waits for its answer does not hold both',
    Effect.fnUntraced(
      function* (_) {
        const { refused } = yield* run({
          A: [{ gate: true }],
          B: [{ gate: true }, { wait: ['C'] }],
          C: [{ gate: true }, { send: 'B' }, { wait: ['B'] }],
        });
        expect(refused).toEqual(['C']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'threads that wait in every slot leave room for the subagents they wait for, behind a queued prompt too',
    Effect.fnUntraced(
      function* (_) {
        const parent = (child: string): Step[] => [{ gate: true }, { delegate: [child] }, { wait: [child] }];
        yield* run(
          {
            Main: [{ gate: true }],
            A: parent('SubA'),
            B: parent('SubB'),
            C: parent('SubC'),
            Late: [],
            SubA: [],
            SubB: [],
            SubC: [],
          },
          { asked: ['Main', 'A', 'B', 'C', 'Late'], gated: ['Main', 'A', 'B', 'C'] },
        );
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'threads that wait in every slot leave room for a queued prompt',
    Effect.fnUntraced(
      function* (_) {
        const wait: Step[] = [{ gate: true }, { wait: ['Main'] }];
        yield* run(
          { Main: [{ gate: true }, { untilBegun: 'Late' }], A: wait, B: wait, C: wait, Late: [] },
          { asked: ['Main', 'A', 'B', 'C', 'Late'], gated: ['Main', 'A', 'B', 'C'] },
        );
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'subagents that wait in every slot leave room for the one they wait for',
    Effect.fnUntraced(
      function* (_) {
        const wait: Step[] = [{ gate: true }, { wait: ['Last'] }];
        const jobs = { Main: [{ delegate: ['S1', 'S2', 'S3', 'Last'] }], S1: wait, S2: wait, S3: wait, Last: [] };
        yield* run(jobs, { asked: ['Main'], gated: ['Main', 'S1', 'S2', 'S3'] });
        expect(results.get('S1')).toContain('Last is done.');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  for (const seed of [1, 2, 3, 4]) {
    it.live(
      `every thread ends, whatever they wait for (seed ${seed})`,
      Effect.fnUntraced(
        function* (_) {
          const random = makeRandom(seed);
          const names = ['A', 'B', 'C', 'D'];
          const others = (name: string) => names.filter((other) => other !== name);
          yield* run(
            Object.fromEntries(
              names.map((name) => [
                name,
                [
                  { gate: true },
                  ...Array.from({ length: 1 + random(3) }, () => ({
                    wait: Array.from({ length: 1 + random(2) }, () => others(name)[random(3)]),
                  })),
                ],
              ]),
            ),
          );
        },
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }
});
