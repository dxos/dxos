//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { vi } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { AiSession } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Query, Ref } from '@dxos/echo';
import { closeFeedWrites } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { Message } from '@dxos/types';

import { getBlockInfo } from './block-info.ts';
import { LiveChatModel, PromptNotSentError } from './chat-model.ts';
import { ChatModelRecorder } from './testing/chat-model-recorder.ts';
import { makeDecoratedSpaceLayer, makeSpaceLayer, makeTestRuntime } from './testing/harness.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

/**
 * The chat model end to end against the real agent process and a scripted model: every indicator the UI
 * binds to is recorded as an event log, and the log is asserted on rather than the end state alone, so a
 * flicker, a missing phase, or a turn that reads idle while the agent works is a test failure.
 */

//
// Gate: a tool the test holds open, so a turn can be observed (and interrupted) mid-flight.
//

const Gate = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.chatModelGate'),
    name: 'Gate',
    description: 'Runs until the test releases it.',
  },
  input: Schema.Struct({ label: Schema.String.annotate({ description: 'Label echoed back' }) }),
  output: Schema.String,
});

/** Per-test gate state; the handler is module-level, so the test installs a fresh gate before each run. */
let gate: { started: Deferred.Deferred<void>; release: Deferred.Deferred<void> } | undefined;

const makeGate = Effect.gen(function* () {
  const next = { started: yield* Deferred.make<void>(), release: yield* Deferred.make<void>() };
  gate = next;
  return next;
});

const GateHandlers = OperationHandlerSet.make(
  Gate.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ label }) {
        const current = gate;
        if (!current) {
          return yield* Effect.die(new Error('Gate not installed.'));
        }
        yield* Deferred.succeed(current.started, undefined);
        yield* Deferred.await(current.release);
        return `${label}: released`;
      }),
    ),
  ),
);

const GateSkill = Skill.make({
  key: 'org.dxos.skill.chatModelGate',
  name: 'Gate',
  tools: Skill.toolDefinitions({ operations: [Gate] }),
});

const gateCall = { parts: [toolCall(Skill.toolName(Gate), { label: 'gate' })] };

const testLayer = (script: ScriptedLanguageModel.Script) =>
  AssistantTestLayer({
    types: [Agent.Session, Feed.Feed, Message.Message],
    operationHandlers: [GateHandlers],
    skills: [GateSkill],
    aiService: scriptedAiService(script),
  });

/** A provider rejection the agent does not retry, carrying the text the chat should surface. */
const providerFailure = (description: string) => ({
  fail: new AiError.AiError({
    module: 'ScriptedLanguageModel',
    method: 'streamText',
    reason: new AiError.InvalidRequestError({ description }),
  }),
});

/**
 * A chat model over the test layer's real agent service, with a recorder attached before anything runs.
 * The chat is named so the first prompt does not schedule a rename, which would draw on the script.
 */
const setup = Effect.fn(function* ({
  skills = [],
  decorateAgent,
  reportStruggles,
}: {
  skills?: Skill.Skill[];
  decorateAgent?: (service: Agent.ServiceApi) => Agent.ServiceApi;
  reportStruggles?: boolean;
} = {}) {
  const feed = yield* Database.add(Feed.make());
  const chat = yield* Database.add(Agent.makeSession({ name: 'Test', feed: Ref.make(feed) }));
  const runtime = yield* Effect.context<Database.Service>();
  const session = yield* EffectEx.acquireReleaseResource(() => new AiSession.Session({ feed, runtime }));
  if (skills.length > 0) {
    yield* Effect.promise(() => session.context.bind({ skills: skills.map(Skill.makeRef), objects: [] }));
  }

  // The UI reads the app-wide registry, which is also where the agent process writes its status.
  const registry = yield* AtomRegistry.AtomRegistry;
  const spaceLayer = decorateAgent ? yield* makeDecoratedSpaceLayer(decorateAgent) : yield* makeSpaceLayer;
  const chatModel = new LiveChatModel(session, yield* makeTestRuntime, feed, spaceLayer, {
    chat: Ref.make(chat),
    observableRegistry: registry,
    reportStruggles,
  });
  // Same options the chat model resolves with, so this is the session it drives rather than a rival.
  const agent = yield* AgentService.bindSession(chat, { location: 'local' });
  const recorder = new ChatModelRecorder(registry, chatModel, { agentRunning: agent.running });
  yield* Effect.addFinalizer(() => Effect.sync(() => recorder.dispose()));
  return { chat, feed, chatModel, recorder, registry };
});

/** How many rows of the recorded thread are the prompt `text`. */
const countPrompt = (thread: string, text: string) =>
  thread.split(' | ').filter((row) => row.startsWith('user') && row.endsWith(`:"${text}"`)).length;

const awaitPromise = <T>(promise: () => Promise<T>) => Effect.promise(promise);

/** The indicator log without the agent's own signal or the thread, which most assertions read apart. */
const INDICATORS = ['active', 'streaming', 'activity', 'error'] as const;

/** Collapses consecutive duplicates, so a phase repeated across steps reads once. */
const dedupe = (values: readonly string[]) => values.filter((value, index) => value !== values[index - 1]);

describe('ChatModel (scripted agent)', { timeout: 30_000 }, () => {
  it.live(
    'a text reply moves every indicator through one turn and back to idle',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup();
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => recorder.untilSettled());

        expect(recorder.violations).toEqual([]);
        expect(recorder.values('active')).toEqual(['false', 'true', 'false']);
        expect(recorder.values('error')).toEqual(['-']);

        // `starting` is set locally before the process can report anything; the agent's own setup
        // phases follow, then content arriving moves the line to `generating` until the turn settles.
        const phases = recorder.values('activity');
        expect(phases[0]).toBe('-');
        expect(phases[1]).toBe('starting');
        expect(phases).toContain('contacting-provider');
        expect(phases.at(-2)).toBe('generating');
        expect(phases.at(-1)).toBe('-');

        // The reply streamed and was then committed: the thread ends as the prompt and its answer.
        expect(recorder.values('streaming')).toContain('true');
        expect(recorder.state.streaming).toBe('false');
        yield* awaitPromise(() =>
          recorder.until((state) => state.thread === 'user[read]:"Hello?" | assistant:"Hello world."'),
        );
      },
      Effect.provide(testLayer([{ delay: '50 millis', parts: [text('Hello world.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a prompt still being sent when its chat closes reaches the agent',
    Effect.fn(
      function* ({ expect }) {
        // Reporting struggles binds a skill before the request, which reads the session's bindings.
        const { chatModel, recorder } = yield* setup({ reportStruggles: true });
        yield* awaitPromise(() => chatModel.conversation.close());
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => recorder.until((state) => state.thread === 'user[read]:"Hello?" | assistant:"Hi."'));
        expect(recorder.values('error')).toEqual(['-']);
      },
      Effect.provide(testLayer([{ parts: [text('Hi.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a prompt follows the skill turned off before it, though the session still opens',
    Effect.fn(
      function* ({ expect }) {
        const { chat, feed } = yield* setup({ skills: [GateSkill] });
        const runtime = yield* Effect.context<Database.Service>();
        const events = Feed.query(feed, Query.type(Trajectory.Event));

        // The opening session's own view of the database, whose first query waits for the test.
        const { db } = yield* Database.Service;
        const read = yield* Deferred.make<void>();
        let reading = false;
        const heldDb = new Proxy(db, {
          get: (target, key) => {
            if (key === 'query' && !reading) {
              return (query: Query.Any) => {
                reading = true;
                const result = target.query(query);
                const run = result.run.bind(result);
                vi.spyOn(result, 'run').mockImplementationOnce(() =>
                  EffectEx.runPromise(Deferred.await(read)).then(() => run()),
                );
                return result;
              };
            }
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });

        const session = new AiSession.Session({
          feed,
          runtime: Context.make(Database.Service, Database.makeService(heldDb)),
        });
        const opening = session.open();
        yield* awaitPromise(() => vi.waitFor(() => expect(reading).toBe(true)));
        const registry = yield* AtomRegistry.AtomRegistry;
        const chatModel = new LiveChatModel(session, yield* makeTestRuntime, feed, yield* makeSpaceLayer, {
          chat: Ref.make(chat),
          observableRegistry: registry,
        });
        const unbinding = session.context.unbind({ skills: [Skill.makeRef(GateSkill)] });
        // The read is released only once the prompt waits for the edit, so the order does not depend on timing.
        const waiting = vi.spyOn(session.context, 'whenWritten');
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => vi.waitFor(() => expect(waiting).toHaveBeenCalled()));
        yield* Deferred.succeed(read, undefined);
        yield* awaitPromise(() => Promise.all([opening, unbinding]));

        const order = yield* awaitPromise(() =>
          vi.waitFor(async () => {
            const written = await EffectEx.runPromise(events.run.pipe(Effect.provide(runtime)));
            const steps = written.flatMap(({ payload, sender }) =>
              payload._tag === 'contextUnbind' || (payload._tag === 'message' && sender.role === 'user')
                ? [payload._tag]
                : [],
            );
            expect(steps).toHaveLength(2);
            return steps;
          }),
        );
        expect(order).toEqual(['contextUnbind', 'message']);
        yield* awaitPromise(() => vi.waitFor(() => expect(registry.get(chatModel.active)).toBe(false)));
        yield* awaitPromise(() => session.close());
      },
      Effect.provide(testLayer([{ parts: [text('Hi.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  for (const moment of ['under way when it is sent', 'over before its turn to be sent'] as const) {
    it.live(
      `a prompt behind a skill change that is not saved is held back until sent again, the change ${moment}`,
      Effect.fn(
        function* ({ expect }) {
          const { feed, chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
          const { db } = yield* Database.Service;
          const { context } = chatModel;
          const connect = yield* closeFeedWrites(db);
          // The store is back at once, so only the chat model can hold the prompt.
          const changing: Promise<void> = context
            .unbind({ skills: [Skill.makeRef(GateSkill)] })
            .catch(() => EffectEx.runPromise(connect));
          chatModel.send({ message: 'Hello?' }, moment.startsWith('over') ? { prepare: () => changing } : {});
          yield* awaitPromise(() => recorder.until((state) => state.error !== '-' && state.active === 'false'));

          expect(Option.getOrUndefined(registry.get(chatModel.error))).toBeInstanceOf(PromptNotSentError);
          expect(context.getSkills().map(({ name }) => name)).toEqual([GateSkill.name]);
          const prompts = Effect.map(Feed.query(feed, Query.type(Trajectory.Event)).run, (events) =>
            events.filter(({ payload }) => payload._tag === 'message'),
          );
          expect(yield* prompts).toEqual([]);

          yield* awaitPromise(() => chatModel.retry());
          yield* awaitPromise(() =>
            recorder.until((state) => state.thread === 'user[read]:"Hello?" | assistant:"Hi."'),
          );
        },
        Effect.provide(testLayer([{ parts: [text('Hi.')] }])),
        TestHelpers.provideTestContext,
      ),
    );
  }

  it.live(
    'a prompt shows in the thread at once and is read before the reply lands',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup();
        chatModel.send({ message: 'Hello?' });
        // Same frame as the send: the row exists before anything was persisted or dispatched.
        expect(recorder.state.thread).toBe('user[sent]:"Hello?"');
        yield* awaitPromise(() => recorder.untilSettled());

        const statuses = dedupe(
          recorder.values('thread').flatMap((thread) => thread.match(/^user\[([a-z]+)\]/)?.[1] ?? []),
        );
        // The row is one row for its whole life, ticking from sent to read once the agent takes it up.
        expect(statuses[0]).toBe('sent');
        expect(statuses.at(-1)).toBe('read');
        expect(recorder.state.thread).toBe('user[read]:"Hello?" | assistant:"Hi."');
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(testLayer([{ delay: '50 millis', parts: [text('Hi.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a turn parked in a tool keeps every indicator up until the tool returns',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'Use the gate.' });
        yield* Deferred.await(started);

        // Nothing is streaming while the tool runs; the line names the tool, and the turn is still active.
        yield* awaitPromise(() => recorder.until((state) => state.activity.startsWith('calling-tool')));
        expect(recorder.state.active).toBe('true');
        expect(recorder.state.agent).toBe('running');

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.untilSettled());

        expect(recorder.violations).toEqual([]);
        expect(recorder.values('active')).toEqual(['false', 'true', 'false']);
        const phases = dedupe(recorder.values('activity').map((phase) => phase.replace(/\(.*\)/, '')));
        expect(phases.indexOf('calling-tool')).toBeGreaterThan(phases.indexOf('starting'));
        // The model is contacted again with the tool's result before the turn ends.
        expect(phases.lastIndexOf('contacting-provider')).toBeGreaterThan(phases.indexOf('calling-tool'));
        expect(recorder.state.thread).toContain('assistant:"Gate released."');
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Gate released.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'every block of a turn that ran here resolves to local, with its time',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { release } = yield* makeGate;
        yield* Deferred.succeed(release, undefined);
        chatModel.send({ message: 'Use the gate.' });
        yield* awaitPromise(() => recorder.untilSettled());
        yield* awaitPromise(() => recorder.until((state) => state.thread.endsWith('assistant:"Gate released."')));

        const rows = registry.get(chatModel.thread).messages;
        const infos = rows.map((row) => getBlockInfo(row));
        expect(infos.map((info) => info.length)).toEqual(rows.map((row) => row.blocks.length));
        expect(infos.flat().map(({ origin }) => origin)).toEqual(infos.flat().map(() => 'local'));
        expect(infos.at(-1)?.[0].duration).toBeGreaterThanOrEqual(0);
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Gate released.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'cancelling mid-tool clears every indicator without reporting an error',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'Use the gate.' });
        yield* Deferred.await(started);
        yield* awaitPromise(() => recorder.until((state) => state.activity.startsWith('calling-tool')));

        yield* awaitPromise(() => chatModel.cancel());
        yield* awaitPromise(() => recorder.until((state) => state.agent !== 'running'));

        expect(recorder.state.active).toBe('false');
        expect(recorder.state.activity).toBe('-');
        expect(recorder.state.streaming).toBe('false');
        // A cancel is the reader's own doing, not a failure to report.
        expect(recorder.values('error')).toEqual(['-']);
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(testLayer([gateCall, { parts: [text('unreachable')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'cancelling a turn the agent took up withdraws nothing and keeps the prompt in the thread',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'Use the gate.' });
        yield* Deferred.await(started);

        const { withdrawn } = yield* awaitPromise(() => chatModel.cancel());
        yield* awaitPromise(() => recorder.until((state) => state.agent !== 'running'));

        // Nothing to give back as a draft: the prompt is the cancelled turn's, in the conversation.
        expect(withdrawn).toBeUndefined();
        expect(countPrompt(recorder.state.thread, 'Use the gate.')).toBe(1);
        expect(recorder.state.thread).toContain('user[read]:"Use the gate."');
      },
      Effect.provide(testLayer([gateCall, { parts: [text('unreachable')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'cancelling before the agent took the prompt withdraws it and drops its row',
    Effect.fn(
      function* ({ expect }) {
        // The agent is held at the door, so the request is in flight with its prompt still unsent.
        const door = yield* Deferred.make<void>();
        const { chatModel, recorder } = yield* setup({
          decorateAgent: (service) => ({
            ...service,
            open: (session, options) => Deferred.await(door).pipe(Effect.andThen(service.open(session, options))),
          }),
        });
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => recorder.until((state) => state.active === 'true'));
        expect(countPrompt(recorder.state.thread, 'Hello?')).toBe(1);

        const cancelling = chatModel.cancel();
        yield* Deferred.succeed(door, undefined);
        const { withdrawn } = yield* awaitPromise(() => cancelling);

        // The prompt reached no conversation, so it is the reader's draft again and not a thread row.
        expect(withdrawn?.message).toBe('Hello?');
        yield* awaitPromise(() => recorder.until((state) => countPrompt(state.thread, 'Hello?') === 0));
        expect(recorder.state.active).toBe('false');
        expect(recorder.values('error')).toEqual(['-']);
      },
      Effect.provide(testLayer([{ parts: [text('unreachable')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'send now stops the running turn and sends that queued prompt ahead of the others',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);

        chatModel.send({ message: 'Second.' });
        chatModel.send({ message: 'Third.' });
        chatModel.send({ message: 'Fourth.' });
        yield* awaitPromise(() =>
          recorder.until((state) =>
            state.thread.endsWith('user[delivered]:"Second." | user[delivered]:"Third." | user[delivered]:"Fourth."'),
          ),
        );

        const third = registry
          .get(chatModel.thread)
          .messages.find((row) => row.blocks.some((block) => block._tag === 'text' && block.text === 'Third.'));
        expect(third).toBeDefined();
        // Pressed twice before the first press took effect.
        yield* awaitPromise(() =>
          Promise.all([chatModel.sendNow(third?.id ?? ''), chatModel.sendNow(third?.id ?? '')]),
        );

        // The gate is never released: the first turn ends because it was stopped, not because it finished.
        yield* awaitPromise(() =>
          recorder.until(
            (state) =>
              state.active === 'false' &&
              state.thread.endsWith(
                [
                  'user[read]:"Third."',
                  'assistant:"Third answer."',
                  'user[read]:"Second."',
                  'assistant:"Second answer."',
                  'user[read]:"Fourth."',
                  'assistant:"Fourth answer."',
                ].join(' | '),
              ),
          ),
        );

        // The stopped turn keeps its prompt, and no queued prompt shows twice for having been sent again.
        const thread = recorder.state.thread;
        expect(['First.', 'Second.', 'Third.', 'Fourth.'].map((prompt) => countPrompt(thread, prompt))).toEqual([
          1, 1, 1, 1,
        ]);
        expect(recorder.values('error')).toEqual(['-']);
      },
      Effect.provide(
        testLayer([
          gateCall,
          { parts: [text('Third answer.')] },
          { parts: [text('Second answer.')] },
          { parts: [text('Fourth answer.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'send now pressed on each of three queued prompts puts the last one pressed first',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);
        const queued = ['Second.', 'Third.', 'Fourth.'];
        queued.forEach((message) => chatModel.send({ message }));
        yield* awaitPromise(() => recorder.until((state) => state.thread.endsWith('user[delivered]:"Fourth."')));

        const rows = registry.get(chatModel.thread).messages;
        const ids = queued.map((prompt) => rows.find((row) => Message.extractText(row) === prompt)?.id ?? '');
        // All pressed before the first takes effect, so the later ones name rows that have moved, the last one twice.
        yield* awaitPromise(() => Promise.all(ids.map((id) => chatModel.sendNow(id))));

        yield* awaitPromise(() =>
          recorder.until(
            (state) =>
              state.active === 'false' && queued.every((prompt) => state.thread.includes(`user[read]:"${prompt}"`)),
          ),
        );
        const thread = recorder.state.thread;
        expect(thread.indexOf('"Fourth."')).toBeLessThan(thread.indexOf('"Third."'));
        expect(queued.map((prompt) => countPrompt(thread, prompt))).toEqual([1, 1, 1]);
      },
      Effect.provide(testLayer([gateCall, ...Array.from({ length: 5 }, () => ({ parts: [text('Answer.')] }))])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'send now pressed on a queued prompt again after another one puts it first again',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);
        const queued = ['Second.', 'Third.'];
        queued.forEach((message) => chatModel.send({ message }));
        yield* awaitPromise(() => recorder.until((state) => state.thread.endsWith('user[delivered]:"Third."')));

        const rows = registry.get(chatModel.thread).messages;
        const [second, third] = queued.map(
          (prompt) => rows.find((row) => Message.extractText(row) === prompt)?.id ?? '',
        );
        yield* awaitPromise(() => Promise.all([second, third, second].map((id) => chatModel.sendNow(id))));

        yield* awaitPromise(() =>
          recorder.until(
            (state) =>
              state.active === 'false' && queued.every((prompt) => state.thread.includes(`user[read]:"${prompt}"`)),
          ),
        );
        const thread = recorder.state.thread;
        expect(thread.indexOf('"Second."')).toBeLessThan(thread.indexOf('"Third."'));
        expect(queued.map((prompt) => countPrompt(thread, prompt))).toEqual([1, 1]);
      },
      Effect.provide(testLayer([gateCall, ...Array.from({ length: 5 }, () => ({ parts: [text('Answer.')] }))])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a prompt sent while send now waits for another one reaches the agent once',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { started } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);
        chatModel.send({ message: 'Second.' });
        yield* awaitPromise(() => recorder.until((state) => state.thread.endsWith('user[delivered]:"Second."')));
        const second = registry.get(chatModel.thread).messages.find((row) => Message.extractText(row) === 'Second.');

        // The press waits for the third prompt's dispatch; the fourth joins the outbox behind it.
        const [third, preparing, fourth] = [
          Promise.withResolvers<void>(),
          Promise.withResolvers<void>(),
          Promise.withResolvers<void>(),
        ];
        const macrotask = () => new Promise((resolve) => setTimeout(resolve));
        yield* awaitPromise(async () => {
          chatModel.send({ message: 'Third.' }, { prepare: () => third.promise });
          let settled = false;
          const pressed = chatModel.sendNow(second?.id ?? '').finally(() => (settled = true));
          // Every step the press can take before the third prompt is let go.
          await macrotask();
          chatModel.send(
            { message: 'Fourth.' },
            {
              prepare: () => {
                preparing.resolve();
                return fourth.promise;
              },
            },
          );
          third.resolve();
          await preparing.promise;
          await recorder.until((state) => state.thread.includes('user[delivered]:"Third."'));
          await macrotask();
          expect(settled).toBe(false);
          expect(recorder.state.thread).toContain('user[delivered]:"Second."');
          fourth.resolve();
          await pressed;
        });

        const queued = ['Second.', 'Third.', 'Fourth.'];
        yield* awaitPromise(() =>
          recorder.until(
            (state) =>
              state.active === 'false' && queued.every((prompt) => state.thread.includes(`user[read]:"${prompt}"`)),
          ),
        );
        const thread = recorder.state.thread;
        expect(queued.map((prompt) => countPrompt(thread, prompt))).toEqual([1, 1, 1]);
        // Its first dispatch, had it still gone through beside the second, would have put it ahead of the others.
        const order = queued.map((prompt) => thread.indexOf(`"${prompt}"`));
        expect(order).toEqual([...order].sort((left, right) => left - right));
      },
      Effect.provide(testLayer([gateCall, ...Array.from({ length: 6 }, () => ({ parts: [text('Answer.')] }))])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a provider failure surfaces its message and clears the working indicators',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup();
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => recorder.untilSettled());
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-'));

        expect(recorder.state.error).toBe('Invalid request. model rejected the request');
        expect(recorder.state.active).toBe('false');
        expect(recorder.state.activity).toBe('-');
        expect(recorder.state.streaming).toBe('false');
        // The error is raised once the turn has ended, never while the turn still reads as working.
        expect(recorder.firstAt('error', (value) => value !== '-')).toBeGreaterThanOrEqual(
          recorder.firstAt('active', 'true') ?? 0,
        );
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(testLayer([providerFailure('model rejected the request')])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a retry after a failure clears the error and runs a fresh turn',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup();
        chatModel.send({ message: 'Hello?' });
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-' && state.active === 'false'));

        yield* awaitPromise(() => chatModel.retry());
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false' && state.error === '-'));

        expect(dedupe(recorder.values('active'))).toEqual(['false', 'true', 'false', 'true', 'false']);
        expect(recorder.values('error')).toEqual(['-', 'Invalid request. transient', '-']);
        expect(recorder.state.thread).toContain('assistant:"Recovered."');
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(testLayer([providerFailure('transient'), { parts: [text('Recovered.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a retry after a failure mid-turn wakes the agent with a hidden prompt and continues the turn',
    Effect.fn(function* ({ expect }) {
      const requests: string[] = [];
      // The tool runs, then the request that carries its result is rejected, as Gemini did an unsigned call.
      const turns = [gateCall, providerFailure('rejected'), { parts: [text('Finished.')] }];
      const script: ScriptedLanguageModel.ScriptedTurnGenerator = (request, index) => {
        requests.push(request.text);
        return turns[index];
      };
      yield* Effect.gen(function* () {
        const { chatModel, recorder, registry } = yield* setup({ skills: [GateSkill] });
        const { release } = yield* makeGate;
        yield* Deferred.succeed(release, undefined);
        chatModel.send({ message: 'Expand each bullet.' });
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-' && state.active === 'false'));
        expect(registry.get(chatModel.retryable)).toBe(true);

        yield* awaitPromise(() => chatModel.retry());
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false' && state.error === '-'));

        // One more request, which tells the model to continue; the tool is not run again.
        expect(requests).toHaveLength(3);
        expect(requests[1]).not.toContain('Continue from where you left off.');
        expect(requests[2]).toContain('Continue from where you left off.');
        // Read from the thread itself, since the recorder shortens the text it logs.
        const shown = registry
          .get(chatModel.thread)
          .messages.flatMap(({ blocks }) =>
            blocks.flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : [])),
          );
        expect(shown).toEqual(['Expand each bullet.', 'Finished.']);
        expect(registry.get(chatModel.retryable)).toBe(false);
      }).pipe(Effect.provide(testLayer(script)));
    }, TestHelpers.provideTestContext),
  );

  it.live(
    'a retry while nothing has failed leaves the running turn alone',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);

        yield* awaitPromise(() => chatModel.retry());
        expect(recorder.state.active).toBe('true');

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false'));
        expect(recorder.values('active')).toEqual(['false', 'true', 'false']);
        expect(recorder.state.thread).toContain('assistant:"Done."');
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Done.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a queued prompt the agent accepts clears the error of one it did not',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({
          skills: [GateSkill],
          decorateAgent: (service) => ({
            ...service,
            sendEvent: (event, options) =>
              JSON.stringify(event.content).includes('Second.')
                ? Effect.die(new Error('offline'))
                : service.sendEvent(event, options),
          }),
        });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);

        chatModel.send({ message: 'Second.' });
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-'));
        chatModel.send({ message: 'Third.' });
        yield* awaitPromise(() => recorder.until((state) => state.error === '-'));
        // Cleared by the accepted prompt, not by the turn ending.
        expect(recorder.state.active).toBe('true');

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false'));
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Done.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'the error of a queued prompt outlasts the turn it was queued behind',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({
          skills: [GateSkill],
          decorateAgent: (service) => ({
            ...service,
            sendEvent: (event, options) =>
              JSON.stringify(event.content).includes('Second.')
                ? Effect.die(new Error('offline'))
                : service.sendEvent(event, options),
          }),
        });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);
        chatModel.send({ message: 'Second.' });
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-'));

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false'));
        expect(recorder.state.thread).toContain('assistant:"Done."');
        expect(recorder.state.error).toBe('An unexpected error occurred.');
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Done.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a turn started elsewhere ends the offer to retry an earlier request',
    Effect.fn(
      function* ({ expect }) {
        const { chat, chatModel, recorder, registry } = yield* setup({
          skills: [GateSkill],
          decorateAgent: (service) => ({
            ...service,
            sendEvent: (event, options) =>
              JSON.stringify(event.content).includes('Third.')
                ? Effect.die(new Error('offline'))
                : service.sendEvent(event, options),
          }),
        });
        // Read throughout, as the chat does; an atom nobody reads is reset, which would hide a stale value.
        const unmount = registry.mount(chatModel.retryable);
        yield* Effect.addFinalizer(() => Effect.sync(unmount));
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* awaitPromise(() => recorder.until((state) => state.error !== '-' && state.active === 'false'));
        expect(registry.get(chatModel.retryable)).toBe(true);

        // A turn started elsewhere leaves the failed request as the last one of this chat model.
        const dispose = chatModel.adopt();
        yield* Effect.addFinalizer(() => Effect.sync(dispose));
        const agent = yield* AgentService.bindSession(chat, { location: 'local' });
        yield* agent.submitPrompt('Second.');
        yield* Deferred.await(started);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'true' && state.error === '-'));
        expect(registry.get(chatModel.retryable)).toBe(false);

        chatModel.send({ message: 'Third.' });
        yield* awaitPromise(() => recorder.until((state) => state.error === 'An unexpected error occurred.'));
        expect(registry.get(chatModel.retryable)).toBe(false);

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false'));
        // The turn that ended is not the one that failed.
        expect(recorder.state.error).toBe('An unexpected error occurred.');
      },
      Effect.provide(testLayer([providerFailure('rejected'), gateCall, { parts: [text('Done.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a prompt sent mid-turn joins the running turn after its tool returns, and the chat stays active throughout',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'First.' });
        yield* Deferred.await(started);

        chatModel.send({ message: 'Second.' });
        // Queued, not dispatched: the running turn is left alone while its tool runs.
        yield* awaitPromise(() => recorder.until((state) => /user\[[a-z]+\]:"Second\."/.test(state.thread)));
        expect(recorder.state.active).toBe('true');

        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.until((state) => state.active === 'false'));

        // One continuous active span: the queued prompt is taken up inside the first turn.
        expect(recorder.values('active')).toEqual(['false', 'true', 'false']);
        expect(recorder.violations).toEqual([]);
        // Read at the tool boundary, so the model's next reply answers it.
        yield* awaitPromise(() =>
          recorder.until((state) => state.thread.endsWith('user[read]:"Second." | assistant:"Both answered."')),
        );
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Both answered.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'consecutive prompts each run a full indicator cycle',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup();
        chatModel.send({ message: 'One?' });
        yield* awaitPromise(() => recorder.untilSettled());
        const firstCycle = recorder.events.length;

        chatModel.send({ message: 'Two?' });
        yield* awaitPromise(() =>
          recorder.until((state) => state.active === 'false' && state.thread.endsWith('assistant:"Two."')),
        );

        expect(recorder.values('active')).toEqual(['false', 'true', 'false', 'true', 'false']);
        const second = recorder.events.slice(firstCycle).filter((event) => event.signal === 'activity');
        expect(second[0]?.value).toBe('starting');
        expect(second.at(-1)?.value).toBe('-');
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(
        testLayer([
          { delay: '20 millis', parts: [text('One.')] },
          { delay: '20 millis', parts: [text('Two.')] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'a remounted chat adopts the turn in flight and shows it as working',
    Effect.fn(
      function* ({ expect }) {
        const { chat, feed, chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'Use the gate.' });
        yield* Deferred.await(started);

        // A second mount of the same chat: a fresh model that did not issue the turn.
        const runtime = yield* Effect.context<Database.Service>();
        const session = yield* EffectEx.acquireReleaseResource(() => new AiSession.Session({ feed, runtime }));
        const registry = yield* AtomRegistry.AtomRegistry;
        const remounted = new LiveChatModel(session, yield* makeTestRuntime, feed, yield* makeSpaceLayer, {
          chat: Ref.make(chat),
          observableRegistry: registry,
        });
        const agent = yield* AgentService.bindSession(chat, { location: 'local' });
        const adopted = new ChatModelRecorder(registry, remounted, { agentRunning: agent.running });
        const dispose = remounted.adopt();
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            dispose();
            adopted.dispose();
          }),
        );

        yield* awaitPromise(() => adopted.until((state) => state.active === 'true'));
        // Attaching is asynchronous, so the remounted model reads idle until it has found the session.
        const adoptedAt = adopted.firstAt('active', 'true') ?? 0;
        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => adopted.untilSettled());
        yield* awaitPromise(() => recorder.untilSettled());

        expect(adopted.violations.filter((violation) => violation.at > adoptedAt)).toEqual([]);
        expect(adopted.values('activity')).toContain('starting');
        expect(recorder.violations).toEqual([]);
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Gate released.')] }])),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'the indicator log of a tool turn reads in order',
    Effect.fn(
      function* ({ expect }) {
        const { chatModel, recorder } = yield* setup({ skills: [GateSkill] });
        const { started, release } = yield* makeGate;
        chatModel.send({ message: 'Use the gate.' });
        yield* Deferred.await(started);
        yield* Deferred.succeed(release, undefined);
        yield* awaitPromise(() => recorder.untilSettled());

        expect(recorder.lines([...INDICATORS, 'agent'])).toEqual([
          'active=false',
          'streaming=false',
          'activity=-',
          'error=-',
          'agent=idle',
          // Set locally the moment the prompt is dispatched, before the process exists to say anything.
          'activity=starting',
          'active=true',
          'agent=running',
          'activity=preparing',
          'activity=loading-history',
          'activity=building-toolkit',
          'activity=encoding-prompt',
          'activity=contacting-provider',
          'activity=generating',
          'streaming=true',
          `activity=calling-tool(${Skill.toolName(Gate)})`,
          // The tool's result goes back to the model as a second request within the same turn.
          'activity=building-toolkit',
          'activity=encoding-prompt',
          'activity=contacting-provider',
          'activity=generating',
          // The agent settles first; the chat clears every indicator together once it has noticed.
          'agent=idle',
          'streaming=false',
          'active=false',
          'activity=-',
        ]);
      },
      Effect.provide(testLayer([gateCall, { parts: [text('Gate released.')] }])),
      TestHelpers.provideTestContext,
    ),
  );
});
