//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as TestClock from 'effect/testing/TestClock';
import { expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, Goals, Lanes, Supervisor, TrajectoryStore } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Feed, Obj, Ref, Type } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { AccessToken, Connection } from '@dxos/link';
import { startTestServer } from '@dxos/mcp-client/testing';
import { type ContentBlock, Message } from '@dxos/types';

import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import { EVAL_TOOL_NAME } from './eval-tool.ts';
import { inlineWithinBudget, makeCodeModeTurnProducer, toToolInput } from './producer.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

const withTestServer = Effect.acquireRelease(
  Effect.promise(() => startTestServer()),
  (server) => Effect.promise(() => server.close()),
);

/** The same call to the test server's one tool, written in each dialect. */
const DIALECTS = [
  { name: 'plain', dialect: PlainDialect, code: `print(await ops['mcp__localhost__get_weather']({ city: 'Paris' }));` },
  {
    name: 'effect',
    dialect: EffectDialect,
    code: `yield* print(yield* Tools['mcp__localhost__get_weather']({ city: 'Paris' }));`,
  },
];

describe('code mode', () => {
  describe.each(DIALECTS)('$name dialect', ({ dialect, code }) => {
    it.effect(
      "calls a connection's MCP tools from code",
      Effect.fnUntraced(
        function* (_) {
          const server = yield* withTestServer;
          yield* Database.add(
            Connection.make({ connectorId: 'mcp', mcp: { url: server.urls.open, protocol: 'http' } }),
          );

          const session = yield* AgentService.createSession();
          yield* session.submitPrompt('What is the weather in Paris?');
          yield* session.waitForCompletion();

          const messages = yield* TrajectoryStore.history(session.feed);
          const results = messages
            .flatMap((message) => message.blocks)
            .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult');
          expect(results).toEqual([expect.objectContaining({ name: EVAL_TOOL_NAME })]);
          expect(results[0].error).toBeUndefined();
          expect(JSON.stringify(results[0].result)).toContain('Weather in Paris');
        },
        Effect.provide(
          AssistantTestLayer({
            types: [AccessToken.AccessToken, Connection.Connection],
            agent: { makeTurnProducer: makeCodeModeTurnProducer({ dialect }) },
            aiService: scriptedAiService([
              { parts: [toolCall(EVAL_TOOL_NAME, { title: 'Run the program', code })] },
              { parts: [text('It is sunny in Paris.')] },
            ]),
          }),
        ),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  });
});

describe('turn cap', () => {
  /** The tools the scripted model was offered on each call of the next test. */
  const offered: (readonly string[])[] = [];
  it.effect(
    'a model that keeps retrying a failing eval is stopped and answers once, without tools',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Make this plan a project with a task for each thing to plan.');
        yield* session.waitForCompletion();

        // Every call that offers `eval` uses it, as the model on preview did; only the last call offers no tools.
        expect(offered).toHaveLength(26);
        expect(offered.slice(0, 25).every((tools) => tools.includes(EVAL_TOOL_NAME))).toBe(true);
        expect(offered.at(-1)).toEqual([]);

        const messages = yield* TrajectoryStore.history(session.feed);
        const results = messages
          .flatMap((message) => message.blocks)
          .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult');
        // The 25th call ran too, so the answer can report it and no call is left without a result.
        expect(results).toHaveLength(25);
        const texts = messages.flatMap((message) =>
          message.sender.role === 'assistant'
            ? message.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : []))
            : [],
        );
        expect(texts).toEqual(['I could not create the project.']);
      },
      Effect.provide(
        AssistantTestLayer({
          agent: { makeTurnProducer: makeCodeModeTurnProducer({ maxTurns: 25 }) },
          aiService: scriptedAiService((request) => {
            offered.push(request.tools);
            return request.tools.length > 0
              ? {
                  parts: [
                    toolCall(EVAL_TOOL_NAME, {
                      title: 'Run the program',
                      code: "throw new Error('milestones: Missing key');",
                    }),
                  ],
                }
              : { parts: [text('I could not create the project.')] };
          }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  /** The tools the scripted model was offered on each call of the next test. */
  const offeredAfterCap: (readonly string[])[] = [];
  it.effect(
    'a model that still calls a tool after the cap is answered with an error and asked again',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Make this plan a project with a task for each thing to plan.');
        yield* session.waitForCompletion();

        expect(offeredAfterCap.slice(-2)).toEqual([[], []]);
        const messages = yield* TrajectoryStore.history(session.feed);
        const texts = messages.flatMap((message) =>
          message.sender.role === 'assistant'
            ? message.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : []))
            : [],
        );
        expect(texts).toEqual(['I could not create the project.']);
      },
      Effect.provide(
        AssistantTestLayer({
          agent: { makeTurnProducer: makeCodeModeTurnProducer({ maxTurns: 2 }) },
          aiService: scriptedAiService((request) => {
            offeredAfterCap.push(request.tools);
            const calls = offeredAfterCap.filter((tools) => tools.length === 0).length;
            return request.tools.length > 0 || calls === 1
              ? {
                  parts: [
                    toolCall(EVAL_TOOL_NAME, {
                      title: 'Run the program',
                      code: "throw new Error('milestones: Missing key');",
                    }),
                  ],
                }
              : { parts: [text('I could not create the project.')] };
          }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('harness extensions', () => {
  const evalCall = toolCall(EVAL_TOOL_NAME, { title: 'Say hello', code: "yield* print('hello');" });
  const nothingMore = Array.from({ length: 4 }, () => ({ parts: [text('Nothing more.')] }));

  const readFeed = Effect.fnUntraced(function* (feed: Feed.Feed) {
    const messages = yield* TrajectoryStore.history(feed);
    return {
      texts: messages.map((message) => Message.extractText(message)),
      results: messages
        .flatMap((message) => message.blocks)
        .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult'),
      goals: yield* Goals.list(feed),
    };
  });

  const offered: { tools: readonly string[]; system: string }[] = [];
  it.effect(
    'an agent that keeps goals has the goal tools beside eval, and an open goal continues the request',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Say hello.');
        yield* session.waitForCompletion();

        const { texts, results, goals } = yield* readFeed(session.feed);
        expect(goals).toEqual([{ id: 'g1', title: 'Say hello', state: 'completed', refs: [] }]);
        expect(results.map(({ name, error }) => [name, error])).toEqual([
          [Goals.GOAL_ADD, undefined],
          [EVAL_TOOL_NAME, undefined],
          [Goals.GOAL_UPDATE, undefined],
        ]);
        expect(texts.filter((line) => line.startsWith('These goals are still open'))).toHaveLength(1);
        expect([...offered[0].tools].sort()).toEqual([EVAL_TOOL_NAME, ...Goals.TOOLS].sort());
        expect(offered[0].system).toContain(`\`${Goals.GOAL_ADD}\``);
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          agent: { makeTurnProducer: makeCodeModeTurnProducer(), extensions: () => ({ goals: true }) },
          aiService: scriptedAiService((request, index) => {
            offered.push({ tools: request.tools, system: request.system });
            return (
              [
                { parts: [toolCall(Goals.GOAL_ADD, { title: 'Say hello' })] },
                { parts: [text('I will say it.')] },
                { parts: [evalCall] },
                { parts: [toolCall(Goals.GOAL_UPDATE, { id: 'g1', state: 'completed' })] },
              ][index] ?? { parts: [text('Nothing more.')] }
            );
          }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a supervisor cannot run code until it hands over with start_work',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Say hello.');
        yield* session.waitForCompletion();

        const { texts, results, goals } = yield* readFeed(session.feed);
        const evals = results.filter(({ name }) => name === EVAL_TOOL_NAME);
        expect(evals).toHaveLength(2);
        expect(evals[0].error).toContain('not available in supervisor mode');
        expect(evals[1].error).toBeUndefined();
        expect(JSON.stringify(evals[1].result)).toContain('hello');
        expect(goals.map(({ state }) => state)).toEqual(['completed']);
        expect(texts.filter((line) => line.startsWith('Mode:')).map((note) => note.split('.')[0])).toEqual([
          'Mode: supervisor',
        ]);
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          agent: {
            makeTurnProducer: makeCodeModeTurnProducer(),
            extensions: () => ({ goals: true, supervisor: true }),
          },
          aiService: scriptedAiService([
            { parts: [evalCall] },
            { parts: [toolCall(Goals.GOAL_ADD, { title: 'Say hello' })] },
            { parts: [toolCall(Supervisor.START_WORK, {})] },
            { parts: [evalCall] },
            { parts: [toolCall(Goals.GOAL_UPDATE, { id: 'g1', state: 'completed' })] },
            { parts: [text('Said hello.')] },
            ...nothingMore,
          ]),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

const { EnableSkills, QueryOperations, QuerySkills } = SkillManagerSkill.Operations;

class Ticket extends Type.makeObject<Ticket>(DXN.make('com.example.type.ticket', '0.1.0'))(
  Schema.Struct({ title: Schema.String, priority: Schema.optional(Schema.Number) }),
) {}

const Score = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.score'),
    name: 'Score',
    description: 'Scores a title for urgency. Returns its length.',
  },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

const AddNote = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.addNote'),
    name: 'Add note',
    description: 'Adds a note to the notebook.',
  },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.String,
});

/** Replaced by the database API, so code mode must not offer it although its skill is enabled. */
const ReadTicket = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.readTicket'),
    name: 'Read ticket',
    description: 'Reads a ticket by reference.',
  },
  input: Schema.Struct({ id: Schema.String }),
  output: Schema.String,
}).pipe(Operation.hiddenInCodeMode);

/** The scenario's operations, made per test with the record of what each was asked to do. */
const makeHandlers = () => {
  const scored: string[] = [];
  const noted: string[] = [];
  const handlers = OperationHandlerSet.make(
    Score.pipe(
      Operation.withHandler(({ title }) =>
        Effect.sync(() => {
          scored.push(title);
          return title.length;
        }),
      ),
    ),
    AddNote.pipe(
      Operation.withHandler(({ text }) =>
        Effect.sync(() => {
          noted.push(text);
          return 'noted';
        }),
      ),
    ),
    ReadTicket.pipe(Operation.withHandler(({ id }) => Effect.succeed(id))),
  );
  return { scored, noted, handlers };
};

/** Enabled in the conversation. */
const ScoreSkill = Skill.make({
  key: 'com.example.skill.score',
  name: 'Scoring',
  description: 'Scores titles.',
  instructions: Template.make({ source: 'Score titles before ranking them.' }),
  tools: Skill.toolDefinitions({ operations: [Score, ReadTicket] }),
});

/** Not enabled, but the agent may enable it. */
const NotesSkill = Skill.make({
  key: 'com.example.skill.notes',
  name: 'Notes',
  description: 'Keeps a notebook.',
  instructions: Template.make({ source: 'Write notes in lower case.' }),
  tools: Skill.toolDefinitions({ operations: [AddNote] }),
  agentCanEnable: true,
});

const toolOf = (operation: Operation.Definition.Any) => JSON.stringify(Skill.toolName(operation));
const keyOf = (operation: Operation.Definition.Any) => String(operation.meta.key);

/** One turn per dialect: find Score, run it and enable Notes, then run Notes' operation on the next model call. */
const SCENARIOS = [
  {
    name: 'plain',
    dialect: PlainDialect,
    querySkillsCall: `await ops[${toolOf(QuerySkills)}](input)`,
    steps: [
      `print(await ops[${toolOf(QueryOperations)}]({ query: 'urgency' }));`,
      // By the operation's key, which the Skill Manager says works as well as its tool name.
      `print(await ops[${JSON.stringify(keyOf(Score))}]({ title: 'Write the docs' }));\n` +
        `print(await ops[${toolOf(EnableSkills)}]({ keys: ['com.example.skill.notes'] }));`,
      `print(await ops[${toolOf(AddNote)}]({ text: 'remember the docs' }));`,
    ],
  },
  {
    name: 'effect',
    dialect: EffectDialect,
    querySkillsCall: `yield* Database.resolve('${keyOf(QuerySkills)}')`,
    steps: [
      `const Query = yield* Database.resolve('${keyOf(QueryOperations)}');\n` +
        "yield* print(yield* Operation.invoke(Query, { query: 'urgency' }));",
      `const Score = yield* Database.resolve('${keyOf(Score)}');\n` +
        "yield* print(yield* Operation.invoke(Score, { title: 'Write the docs' }));\n" +
        `const Enable = yield* Database.resolve('${keyOf(EnableSkills)}');\n` +
        "yield* print(yield* Operation.invoke(Enable, { keys: ['com.example.skill.notes'] }));",
      `const AddNote = yield* Database.resolve('${keyOf(AddNote)}');\n` +
        "yield* print(yield* Operation.invoke(AddNote, { text: 'remember the docs' }));",
    ],
  },
];

describe('parallel threads', () => {
  const requests: ScriptedLanguageModel.ScriptedRequest[] = [];

  it.live(
    'the notes a turn is given open no threads, and a thread can hand its request to the one running',
    Effect.fnUntraced(
      function* (_) {
        requests.length = 0;
        const session = yield* AgentService.createSession();
        yield* session.submitPrompt('Write a poem about the sea.');
        yield* session.submitPrompt('Actually, make the poem short.');
        yield* session.waitForCompletion();

        const { state: view } = yield* TrajectoryStore.load(session.feed, Reducer.thread);
        // One lane per prompt: a mode note is not a prompt.
        expect(view.lanes.map((lane) => [lane.kind, lane.status])).toEqual([
          ['turn', 'done'],
          ['light', 'done'],
        ]);
        const notes = view.items.filter((item) =>
          item.blocks.some((block) => block._tag === 'text' && block.text.startsWith('Mode: supervisor')),
        );
        expect(notes.map((item) => item.sender.role)).toEqual(['event', 'event']);
        // The first turn read the handed-over request at its next step, and has the thread tools beside `eval`.
        expect(requests.at(-1)?.text).toContain('Actually, make the poem short.');
        expect(requests[0].tools).toEqual(
          expect.arrayContaining([EVAL_TOOL_NAME, Lanes.THREAD_SEND, 'thread_wait', 'thread_delegate']),
        );
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Alarm.Alarm],
          agent: {
            makeTurnProducer: makeCodeModeTurnProducer({ dialect: EffectDialect }),
            threading: () => ({ limit: 3 }),
            extensions: () => ({ goals: true, supervisor: true }),
          },
          aiService: scriptedAiService((request) => {
            requests.push(request);
            const [, sibling] = /<thread id="([^"]+)"/.exec(request.text) ?? [];
            const answered = request.prompt.content.at(-1)?.role === 'tool';
            if (request.text.includes('You are thread')) {
              return {
                parts: [
                  answered
                    ? text('Handed over.')
                    : toolCall(Lanes.THREAD_SEND, { thread: sibling, message: 'Make it short.', finish: true }),
                ],
              };
            }
            const started = JSON.stringify(request.prompt.content).includes('Mode: worker');
            return started
              ? { parts: [text('A short poem.')] }
              : { delay: '3 seconds', parts: [toolCall(Supervisor.START_WORK, {})] };
          }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe("code mode states the enabled skills and the Skill Manager's lookups", () => {
  describe.each(SCENARIOS)('$name dialect', ({ dialect, steps, querySkillsCall }) => {
    /** The system prompt, and the conversation's text, of every model call. */
    const systems: string[] = [];
    const conversations: string[] = [];
    const { scored, noted, handlers } = makeHandlers();

    it.effect(
      'states the enabled skills, and the model finds, enables and calls the rest from code',
      Effect.fnUntraced(
        function* (_) {
          yield* TestClock.setTime(Date.UTC(2026, 10, 19, 12));
          const session = yield* AgentService.createSession({ skills: [ScoreSkill] });
          yield* session.submitPrompt('Score "Write the docs", then note it.');
          yield* session.waitForCompletion();

          expect(systems).toHaveLength(steps.length + 1);
          // One system prompt for the whole turn, so the prompt cache holds across its calls.
          expect(new Set(systems).size).toBe(1);
          const [system] = systems;
          expect(system).toContain('Today is Thursday, 2026-11-19 (UTC).');
          // The plain dialect lists its operations; the Effect dialect has the model discover them with `search`.
          const lists = dialect !== EffectDialect;
          expect(system).toContain(
            lists
              ? 'The skills enabled in this conversation are stated in this prompt'
              : '`yield* search(words)` finds the rest',
          );
          expect(system.includes(querySkillsCall)).toBe(lists);
          expect(system.includes('yield* search(words)')).toBe(!lists);
          // Only a dialect that looks operations up mid-program can call an enabled skill's at once.
          expect(system).toContain(
            lists
              ? 'its instructions and operations are stated from your next eval call'
              : 'its operations resolve right after that, in the same program',
          );
          // The plain dialect names the lookup by the tool name the Operations section lists; the Effect dialect
          // finds types with `search`, whose type hits carry their fields.
          expect(system).toContain(
            lists
              ? "find them, and their fields, with the Skill Manager's `assistant-toolkit-query-types`"
              : 'find them, and their fields, with `yield* search(words)`',
          );
          // The enabled Scoring skill's rules and operation are stated; the Notes skill is not enabled yet.
          // Both dialects state an enabled skill's instructions while they fit the budget; the Effect dialect's index
          // also says they are stated, so the model does not read them again.
          expect(system).toContain('Score titles before ranking them');
          expect(system.includes('## Enabled skills')).toBe(!lists);
          expect(system.includes('are under "Skills Definitions" below')).toBe(!lists);
          expect(system.includes('Scores a title for urgency')).toBe(lists);
          // An operation the database API replaces is left out of the Effect dialect, though its skill is enabled; the
          // plain dialect has no database API to replace it with.
          expect(system.includes('Reads a ticket by reference')).toBe(dialect !== EffectDialect);
          expect(system).not.toContain('Write notes in lower case');
          // No types, and no skill that is not enabled.
          expect(system).not.toContain('com.example.type.ticket');

          // The Notes skill is enabled by the second eval, so a notice states it, and its operation, from the call
          // after it.
          const enabledAt = 2;
          conversations.forEach((conversation, index) => {
            if (index < enabledAt) {
              expect(conversation).not.toContain('Write notes in lower case');
            } else {
              expect(conversation).toContain('Skills enabled in this turn');
              expect(conversation).toContain('Write notes in lower case');
              expect(conversation).toContain('Operations available in this turn');
              expect(conversation).toContain(lists ? 'Adds a note to the notebook' : keyOf(AddNote));
            }
          });

          const messages = yield* TrajectoryStore.history(session.feed);
          const results = messages
            .flatMap((message) => message.blocks)
            .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult');
          expect(results.map(({ name, error }) => ({ name, error }))).toEqual(
            steps.map(() => ({ name: EVAL_TOOL_NAME, error: undefined })),
          );
          expect(JSON.stringify(results[0].result)).toContain('com.example.operation.score');
          expect(scored).toEqual(['Write the docs']);
          // Callable on the model call after the one that enabled its skill.
          expect(noted).toEqual(['remember the docs']);
        },
        Effect.provide(
          AssistantTestLayer({
            types: [Ticket, Feed.Feed, Skill.Skill],
            operationHandlers: [SkillManagerSkill.Handlers, handlers],
            skills: [ScoreSkill, NotesSkill],
            agent: { makeTurnProducer: makeCodeModeTurnProducer({ dialect }) },
            aiService: scriptedAiService((request, index) => {
              systems.push(request.system);
              conversations.push(request.text);
              const code = steps[index];
              return code === undefined
                ? { parts: [text('Scored and noted.')] }
                : { parts: [toolCall(EVAL_TOOL_NAME, { title: 'Run the program', code })] };
            }),
          }),
        ),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  });
});

describe('code mode calls an enabled skill in the program that enabled it', () => {
  const { noted, handlers } = makeHandlers();

  it.effect(
    'effect dialect: enable, resolve and invoke in one eval; an unknown key still fails as before',
    Effect.fnUntraced(
      function* (_) {
        // A host whose registry holds operation records (as Composer's registry sync adds them) resolves the key to this
        // record, which `Operation.invoke` cannot run.
        const { db } = yield* Database.Service;
        db.registry.add([Operation.serialize(AddNote)]);
        const session = yield* AgentService.createSession({ skills: [ScoreSkill] });
        yield* session.submitPrompt('Note "remember the docs".');
        yield* session.waitForCompletion();

        const messages = yield* TrajectoryStore.history(session.feed);
        const results = messages
          .flatMap((message) => message.blocks)
          .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult');
        expect(results).toHaveLength(2);
        expect(results[0].error).toBeUndefined();
        expect(JSON.stringify(results[0].result)).toContain('noted');
        expect(noted).toEqual(['remember the docs']);
        // The real resolver's failure, not a lookup miss, names what the code got wrong.
        expect(results[1].error).toContain('com.example.operation.missing');
      },
      Effect.provide(
        AssistantTestLayer({
          types: [Ticket, Feed.Feed, Skill.Skill],
          operationHandlers: [SkillManagerSkill.Handlers, handlers],
          skills: [ScoreSkill, NotesSkill],
          agent: { makeTurnProducer: makeCodeModeTurnProducer({ dialect: EffectDialect }) },
          aiService: scriptedAiService([
            {
              parts: [
                toolCall(EVAL_TOOL_NAME, {
                  title: 'Run the program',
                  code:
                    `const Enable = yield* Database.resolve('${keyOf(EnableSkills)}');\n` +
                    "yield* Operation.invoke(Enable, { keys: ['com.example.skill.notes'] });\n" +
                    `const AddNote = yield* Database.resolve('${keyOf(AddNote)}');\n` +
                    "yield* print(yield* Operation.invoke(AddNote, { text: 'remember the docs' }));",
                }),
              ],
            },
            {
              parts: [
                toolCall(EVAL_TOOL_NAME, {
                  title: 'Run the program',
                  code: "yield* Database.resolve('dxn:com.example.operation.missing');",
                }),
              ],
            },
            { parts: [text('Noted.')] },
          ]),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('inlineWithinBudget', () => {
  it.effect(
    'states skills in order while their instructions fit, and skips one that would overflow',
    Effect.fnUntraced(
      function* (_) {
        const skill = (name: string, length: number) =>
          Skill.make({
            key: `com.example.skill.${name}`,
            name,
            instructions: Template.make({ source: 'x'.repeat(length) }),
          });
        const [small, large, last] = [skill('small', 40), skill('large', 100), skill('last', 50)];
        const inlined = yield* inlineWithinBudget([small, large, last], 100);
        expect(inlined.map(({ name }) => name)).toEqual(['small', 'last']);
      },
      Effect.provide(AssistantTestLayer({})),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('toToolInput', () => {
  it.effect(
    'passes a ref as the URI string a tool reference field decodes, at any depth',
    Effect.fnUntraced(
      function* (_) {
        const ticket = yield* Database.add(Obj.make(Ticket, { title: 'Write the docs' }));
        const uri = String(Ref.make(ticket).uri);
        const input = JSON.parse(toToolInput({ target: Ref.make(ticket), files: [Ref.make(ticket)], note: 'x' }));
        expect(input).toEqual({ target: uri, files: [uri], note: 'x' });
        expect(toToolInput(undefined)).toEqual('{}');
      },
      Effect.provide(AssistantTestLayer({ types: [Ticket] })),
      TestHelpers.provideTestContext,
    ),
  );
});
