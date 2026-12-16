//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, Goals, Supervisor, TrajectoryStore } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';
import { type ExtensionOptions } from './session-process.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** A tool that is not a goal tool, so a mode has something to refuse. */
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

type Step = ScriptedLanguageModel.ScriptedTurn;

/** A session process with `extensions` on, whose model plays `script` and then replies plainly. */
const layer = (extensions: ExtensionOptions, script: Step[]) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [EchoSkill],
    agent: { extensions: () => extensions },
    aiService: scriptedAiService([...script, ...Array.from({ length: 8 }, () => ({ parts: [text('Nothing more.')] }))]),
  });

/** What the model was shown and what its tools answered, as the assertions read them. */
const readFeed = (feed: Feed.Feed) =>
  Effect.gen(function* () {
    const messages = yield* TrajectoryStore.history(feed);
    const texts = messages.map((message) => Message.extractText(message));
    const results = messages.flatMap((message) =>
      message.blocks.filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult'),
    );
    return { texts, results, goals: yield* Goals.list(feed) };
  });

const followUps = (texts: readonly string[]) => texts.filter((line) => line.startsWith('These goals are still open'));

describe('goals extension (scripted)', () => {
  it.effect(
    'an open goal continues the request until the agent finishes it',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, goals } = yield* readFeed(session.feed);
        expect(goals).toEqual([{ id: 'g1', title: 'Write the report', state: 'completed', refs: [], note: 'Sent.' }]);
        // One follow-up named the goal; none came once it was finished.
        expect(followUps(texts)).toHaveLength(1);
        expect(followUps(texts)[0]).toContain('[todo] g1: Write the report');
      },
      Effect.provide(
        layer({ goals: true }, [
          { parts: [toolCall(Goals.GOAL_ADD, { title: 'Write the report' })] },
          { parts: [text('I will write it.')] },
          { parts: [toolCall(Goals.GOAL_UPDATE, { id: 'g1', state: 'completed', note: 'Sent.' })] },
          { parts: [text('The report is written.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'follow-ups stop once they change no goal, and the goal stays open',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, goals } = yield* readFeed(session.feed);
        expect(goals.map((goal) => goal.state)).toEqual(['todo']);
        expect(followUps(texts)).toHaveLength(2);
      },
      Effect.provide(
        layer({ goals: { maxIdle: 2 } }, [{ parts: [toolCall(Goals.GOAL_ADD, { title: 'Write the report' })] }]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a blocked goal and a backlog goal do not keep the agent running',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Plan the launch.');
        yield* session.waitForCompletion();

        const { texts, goals } = yield* readFeed(session.feed);
        expect(goals.map((goal) => goal.state)).toEqual(['blocked', 'backlog']);
        expect(followUps(texts)).toHaveLength(0);
      },
      Effect.provide(
        layer({ goals: true }, [
          {
            parts: [
              toolCall(Goals.GOAL_ADD, { title: 'Get the budget approved', state: 'blocked' }),
              toolCall(Goals.GOAL_ADD, { title: 'Book a venue', state: 'backlog' }),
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
    'without the extension no turn has goal tools and nothing follows up',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write the report.');
        yield* session.waitForCompletion();

        const { texts, goals } = yield* readFeed(session.feed);
        expect(goals).toEqual([]);
        expect(followUps(texts)).toHaveLength(0);
        expect(texts.some((line) => line.startsWith('Mode:'))).toBe(false);
      },
      Effect.provide(layer({}, [{ parts: [text('Written.')] }])),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('supervisor extension (scripted)', () => {
  it.effect(
    'the supervisor hands over with start_work, and the same turn does the goals',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [EchoSkill] });
        yield* session.submitPrompt('Say hello to the team.');
        yield* session.waitForCompletion();

        const { texts, results, goals } = yield* readFeed(session.feed);
        const echoes = results.filter((result) => result.name === Skill.toolName(Echo));
        // Before the hand-over the tool is refused; after it, the same turn runs it.
        expect(echoes).toHaveLength(2);
        expect(echoes[0].error).toContain('not available in supervisor mode');
        expect(echoes[0].error).toContain(Supervisor.START_WORK);
        expect(echoes[1].result).toContain('echo: hello');
        expect(goals.map((goal) => goal.state)).toEqual(['completed']);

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
        layer({ goals: true, supervisor: true }, [
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Goals.GOAL_ADD, { title: 'Say hello to the team' })] },
          { parts: [toolCall(Supervisor.START_WORK, {})] },
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Goals.GOAL_UPDATE, { id: 'g1', state: 'completed' })] },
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

        const { texts, results, goals } = yield* readFeed(session.feed);
        const echoes = results.filter((result) => result.name === Skill.toolName(Echo));
        // The supervisor's call was answered without running the tool; the worker's ran.
        expect(echoes).toHaveLength(2);
        expect(echoes[0].error).toContain('not available in supervisor mode');
        expect(echoes[0].error).toContain(Goals.GOAL_ADD);
        expect(echoes[1].result).toContain('echo: hello');
        expect(goals.map((goal) => goal.state)).toEqual(['completed']);

        // Each mode is announced once, where the conversation switches to it, and the worker is given the goals.
        const notes = texts.filter((line) => line.startsWith('Mode:'));
        expect(notes.map((note) => note.split('.')[0])).toEqual(['Mode: supervisor', 'Mode: worker']);
        expect(followUps(texts)).toHaveLength(1);
        expect(texts.indexOf(notes[1])).toBeGreaterThan(texts.indexOf(followUps(texts)[0]));
      },
      Effect.provide(
        layer({ goals: true, supervisor: true }, [
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Goals.GOAL_ADD, { title: 'Say hello to the team' })] },
          { parts: [text('Planned.')] },
          { parts: [toolCall(Skill.toolName(Echo), { label: 'hello' })] },
          { parts: [toolCall(Goals.GOAL_UPDATE, { id: 'g1', state: 'completed' })] },
          { parts: [text('Said hello.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
