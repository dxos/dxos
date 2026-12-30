//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, Steps, Supervisor, TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { type Feed, Obj } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { type ContentBlock, Message, Task } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';
import { type ExtensionOptions } from './session-process.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** A tool that is not a step tool, so a mode has something to refuse. */
const Echo = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.echo'),
    name: 'Echo',
    description: 'Returns its label.',
  },
  input: Schema.Struct({ label: Schema.String.annotate({ description: 'Label echoed back' }) }),
  output: Schema.String,
});

const handlers = OperationHandlerSet.make(
  Echo.pipe(Operation.withHandler(({ label }) => Effect.succeed(`echo: ${label}`))),
);

const EchoSkill = Skill.make({
  key: 'org.dxos.skill.echo',
  name: 'Echo',
  tools: Skill.toolDefinitions({ operations: [Echo] }),
});

type Turn = ScriptedLanguageModel.ScriptedTurn;

/** Past the size at which a session summarizes its history. */
const LONG_PROMPT = 'word '.repeat(100_000);

const NOTHING_MORE: Turn = { parts: [text('Nothing more.')] };

/** A session process with `extensions` on, whose model plays `script` and then replies plainly. */
const layer = (extensions: ExtensionOptions, script: Turn[] | ScriptedLanguageModel.ScriptedTurnGenerator) =>
  AssistantTestLayer({
    types: [Alarm.Alarm, Task.Task],
    operationHandlers: [handlers],
    skills: [EchoSkill],
    agent: { extensions: () => extensions },
    aiService: scriptedAiService(
      typeof script === 'function' ? script : (_request, index) => script[index] ?? NOTHING_MORE,
    ),
  });

/** What the model was shown and what its tools answered, as the assertions read them. */
const readFeed = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const messages = yield* TrajectoryStore.history(feed);
  const texts = messages.map((message) => Message.extractText(message));
  const results = messages.flatMap((message) =>
    message.blocks.filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult'),
  );
  return { texts, results, steps: yield* Steps.list(feed) };
});

const followUps = (texts: readonly string[]) => texts.filter((line) => line.startsWith('These steps are still open'));

describe('steps extension (scripted)', () => {
  it.effect(
    'an open step continues the request until the agent finishes it',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, steps } = yield* readFeed(session.feed);
        expect(steps).toEqual([{ id: 's1', title: 'Write the report', status: 'done', refs: [], note: 'Sent.' }]);
        // One follow-up named the step; none came once it was finished.
        expect(followUps(texts)).toHaveLength(1);
        expect(followUps(texts)[0]).toContain('[todo] s1: Write the report');
      },
      Effect.provide(
        layer({ steps: true }, [
          { parts: [toolCall(Steps.STEP_ADD, { title: 'Write the report' })] },
          { parts: [text('I will write it.')] },
          { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', status: 'done', note: 'Sent.' })] },
          { parts: [text('The report is written.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'follow-ups stop once they change no step, and the step stays open',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, steps } = yield* readFeed(session.feed);
        expect(steps.map((step) => step.status)).toEqual(['todo']);
        expect(followUps(texts)).toHaveLength(2);
      },
      Effect.provide(
        layer({ steps: { maxIdle: 2 } }, [{ parts: [toolCall(Steps.STEP_ADD, { title: 'Write the report' })] }]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a blocked step and a backlog step do not keep the agent running',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Plan the launch.');
        yield* session.waitForCompletion();

        const { texts, steps } = yield* readFeed(session.feed);
        expect(steps.map((step) => step.status)).toEqual(['blocked', 'backlog']);
        expect(followUps(texts)).toHaveLength(0);
      },
      Effect.provide(
        layer({ steps: true }, [
          {
            parts: [
              toolCall(Steps.STEP_ADD, { title: 'Get the budget approved', status: 'blocked' }),
              toolCall(Steps.STEP_ADD, { title: 'Book a venue', status: 'backlog' }),
            ],
          },
          { parts: [text('Waiting on the budget.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'the open steps are said again only after a summary replaced the history',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        const say = Effect.fnUntraced(function* (content: string) {
          yield* session.submitPrompt(content);
          yield* session.waitForCompletion();
          const { texts } = yield* readFeed(session.feed);
          return texts.filter((line) => line.includes('The steps of this session that are not finished'));
        });
        yield* say('Write the report.');
        expect(yield* say('How is it going?')).toEqual([]);
        yield* say(LONG_PROMPT);
        const restated = yield* say('And now?');
        expect(restated).toHaveLength(1);
        expect(restated[0]).toContain('s1: Write the report');
      },
      Effect.provide(
        layer({ steps: true }, [
          { parts: [toolCall(Steps.STEP_ADD, { title: 'Write the report' })] },
          { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', status: 'blocked', note: 'No data.' })] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'without the extension no turn has step tools and nothing follows up',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, steps } = yield* readFeed(session.feed);
        expect(steps).toEqual([]);
        expect(followUps(texts)).toHaveLength(0);
        expect(texts.some((line) => line.startsWith('Mode:'))).toBe(false);
      },
      Effect.provide(layer({}, [{ parts: [text('Written.')] }])),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('steps and tasks (scripted)', () => {
  /** Runs one prompt of a session that has one task, already started. */
  const runWithTask = Effect.fnUntraced(function* () {
    const session = yield* AgentService.createSession();
    const task = yield* Agent.addTask(session.chat, 'Launch', { status: 'started' });
    yield* session.submitPrompt(`You are assigned ${Obj.getURI(task)}.`);
    yield* session.waitForCompletion();
    return { task, view: yield* Steps.load(session.feed), ...(yield* readFeed(session.feed)) };
  });

  /** Plays `turns`, given the URI of the task the prompt names. */
  const scriptFor = (turns: (task: string) => Turn[]): ScriptedLanguageModel.ScriptedTurnGenerator => {
    let script: Turn[] | undefined;
    return (request, index) => {
      script ??= turns(/echo:\S+(?=\.)/.exec(request.text)?.[0] ?? 'missing');
      return script[index] ?? NOTHING_MORE;
    };
  };

  it.effect(
    'a step goes under the task it serves, both are timed, and the task is not one of the steps',
    Effect.fnUntraced(
      function* (_) {
        const { task, view, results } = yield* runWithTask();
        expect(view.steps.map(({ id, status, parent }) => ({ id, status, parent }))).toEqual([
          { id: 's1', status: 'done', parent: task.id },
          { id: 's2', status: 'done', parent: 's1' },
        ]);
        expect(results[0].result).toContain(`- task [started] ${Obj.getURI(task)}: Launch`);
        expect(view.tasks).toEqual([{ id: task.id, status: 'started' }]);
        expect(view.timings[task.id].since).toBeDefined();
        expect(view.timings.s1).toBeDefined();
        expect(view.timings.s1.since).toBeUndefined();
      },
      Effect.provide(
        layer(
          { steps: true },
          scriptFor((task) => [
            { parts: [toolCall(Steps.STEP_ADD, { title: 'Write it', parent: task, status: 'started' })] },
            { parts: [toolCall(Steps.STEP_ADD, { title: 'Outline', parent: 's1', status: 'started' })] },
            { parts: [toolCall(Steps.STEP_UPDATE, { id: 's2', status: 'done' })] },
            { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', status: 'done' })] },
            { parts: [text('Written.')] },
          ]),
        ),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'the step tools refuse a task, an unknown parent and a loop, and change nothing',
    Effect.fnUntraced(
      function* (_) {
        const { view, results } = yield* runWithTask();
        const answers = results.map(({ result }) => result ?? '');
        expect(answers[2]).toContain('is a task, not a step');
        expect(answers[3]).toContain('nowhere is neither a step nor a task');
        expect(answers[4]).toContain('s2 is part of s1');
        expect(view.steps.map(({ id, parent }) => ({ id, parent }))).toEqual([
          { id: 's1', parent: undefined },
          { id: 's2', parent: undefined },
        ]);
      },
      Effect.provide(
        layer(
          { steps: true },
          scriptFor((task) => [
            { parts: [toolCall(Steps.STEP_ADD, { title: 'One', status: 'blocked' })] },
            { parts: [toolCall(Steps.STEP_ADD, { title: 'Two', status: 'blocked', parent: 's1' })] },
            { parts: [toolCall(Steps.STEP_UPDATE, { id: task, status: 'done' })] },
            { parts: [toolCall(Steps.STEP_ADD, { title: 'Three', parent: 'nowhere' })] },
            { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', parent: 's2' })] },
            { parts: [toolCall(Steps.STEP_UPDATE, { id: 's2', parent: 'session' })] },
            { parts: [text('Done.')] },
          ]),
        ),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "a task finished between prompts is recorded by the next one, dated by the task's own history",
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        const task = yield* Agent.addTask(session.chat, 'Launch');
        Task.setStatus(task, 'started');
        yield* session.submitPrompt('Start.');
        yield* session.waitForCompletion();
        const { since } = (yield* Steps.load(session.feed)).timings[task.id];
        expect(since).toBe(Date.parse(Task.statusChangedAt(task) ?? ''));

        Task.setStatus(task, 'done');
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();
        const view = yield* Steps.load(session.feed);
        expect(view.tasks).toEqual([{ id: task.id, status: 'done' }]);
        expect(view.timings[task.id]).toEqual({ spent: Date.parse(Task.statusChangedAt(task) ?? '') - (since ?? 0) });
      },
      Effect.provide(layer({}, [])),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a task done again between prompts is recorded once, and one failed with no entry when it is found',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        const again = yield* Agent.addTask(session.chat, 'Again');
        const failed = yield* Agent.addTask(session.chat, 'Failed');
        const date = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
        const prompt = Effect.fnUntraced(function* () {
          yield* session.submitPrompt('Go on.');
          yield* session.waitForCompletion();
        });
        Task.setStatus(again, 'started', { date: date(90) });
        Task.setStatus(failed, 'started', { date: date(90) });
        yield* prompt();
        Task.setStatus(again, 'done', { date: date(80) });
        yield* prompt();

        Task.setStatus(again, 'started', { date: date(70) });
        Task.setStatus(again, 'done', { date: date(60) });
        Task.setStatus(failed, 'blocked', { date: date(50) });
        Obj.update(failed, (failed) => {
          failed.status = 'failed';
        });
        const found = Date.now();
        yield* prompt();
        const view = yield* Steps.load(session.feed);
        expect(view.changed[again.id]).toBe(Date.parse(Task.statusChangedAt(again) ?? ''));
        expect(view.changed[failed.id]).toBeGreaterThanOrEqual(found);
        // The clock stops where the log last saw the task move.
        expect(Math.round((view.timings[failed.id]?.spent ?? 0) / 60_000)).toBe(40);

        // Nothing changed since, so a resume writes nothing.
        yield* prompt();
        const events = yield* TrajectoryStore.read(session.feed);
        const records = events.filter(
          ({ payload }) => payload._tag === 'custom' && payload.type === Steps.TASK_EVENT_TYPE,
        );
        expect(records).toHaveLength(5);
      },
      Effect.provide(layer({}, [])),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a change of a task while its session runs has the date in its log, or the time of the write when none was logged',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        const task = yield* Agent.addTask(session.chat, 'Launch', { status: 'started' });
        const recorder = yield* Effect.forkChild(Steps.recordTasks(session.chat, session.feed));
        /** The time of the task, once the recorder has written that it is `status`. */
        const recorded = Effect.fnUntraced(function* (status: Task.Status) {
          while (true) {
            const { tasks, timings } = yield* Steps.load(session.feed);
            if (tasks.some((record) => record.id === task.id && record.status === status)) {
              return timings[task.id];
            }
            // The feed is written in real time, which the test clock does not advance.
            yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 10)));
          }
        });

        const { since = 0 } = yield* recorded('started');
        Task.setStatus(task, 'done', { date: new Date(since + 7_000).toISOString() });
        expect(yield* recorded('done')).toEqual({ spent: 7_000 });

        const before = Date.now();
        Obj.update(task, (task) => {
          task.status = 'started';
        });
        const again = yield* recorded('started');
        expect(again.spent).toBe(7_000);
        expect(again.since).toBeGreaterThanOrEqual(before);
        expect(again.since).toBeLessThan(since + 7_000);
        yield* Fiber.interrupt(recorder);
      },
      Effect.provide(layer({}, [])),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('supervisor extension (scripted)', () => {
  it.effect(
    'the supervisor hands over with start_work, and the same turn does the steps',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [EchoSkill] });
        yield* session.submitPrompt('Say hello to the team.');
        yield* session.waitForCompletion();

        const { texts, results, steps } = yield* readFeed(session.feed);
        const echoes = results.filter((result) => result.name === Skill.toolName(Echo));
        // Before the hand-over the tool is refused; after it, the same turn runs it.
        expect(echoes).toHaveLength(2);
        expect(echoes[0].error).toContain('not available in supervisor mode');
        expect(echoes[0].error).toContain(Supervisor.START_WORK);
        expect(echoes[1].result).toContain('echo: hello');
        expect(steps.map((step) => step.status)).toEqual(['done']);

        // The worker's note is the result of the hand-over, so no second turn and no follow-up were needed.
        const handover = results.find((result) => result.name === Supervisor.START_WORK);
        expect(handover?.result).toContain('Mode: worker');
        expect(texts.filter((line) => line.startsWith('Mode:')).map((note) => note.split('.')[0])).toEqual([
          'Mode: supervisor',
        ]);
        expect(followUps(texts)).toHaveLength(0);
        // The supervisor wrote nothing of its own: the only reply is the worker's.
        expect(texts).not.toContain('Planned.');
        expect(texts).toContain('Said hello.');
      },
      Effect.provide(
        layer({ steps: true, supervisor: true }, [
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Steps.STEP_ADD, { title: 'Say hello to the team' })] },
          { parts: [toolCall(Supervisor.START_WORK, {})] },
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', status: 'done' })] },
          { parts: [text('Said hello.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a supervisor that ends without handing over is followed by a worker turn',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [EchoSkill] });
        yield* session.submitPrompt('Say hello to the team.');
        yield* session.waitForCompletion();

        const { texts, results, steps } = yield* readFeed(session.feed);
        const echoes = results.filter((result) => result.name === Skill.toolName(Echo));
        // The supervisor's call was answered without running the tool; the worker's ran.
        expect(echoes).toHaveLength(2);
        expect(echoes[0].error).toContain('not available in supervisor mode');
        expect(echoes[0].error).toContain(Steps.STEP_ADD);
        expect(echoes[1].result).toContain('echo: hello');
        expect(steps.map((step) => step.status)).toEqual(['done']);

        // Each mode is announced once, where the conversation switches to it, and the worker is given the steps.
        const notes = texts.filter((line) => line.startsWith('Mode:'));
        expect(notes.map((note) => note.split('.')[0])).toEqual(['Mode: supervisor', 'Mode: worker']);
        expect(followUps(texts)).toHaveLength(1);
        expect(texts.indexOf(notes[1])).toBeGreaterThan(texts.indexOf(followUps(texts)[0]));
      },
      Effect.provide(
        layer({ steps: true, supervisor: true }, [
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Steps.STEP_ADD, { title: 'Say hello to the team' })] },
          { parts: [text('Planned.')] },
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Steps.STEP_UPDATE, { id: 's1', status: 'done' })] },
          { parts: [text('Said hello.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
