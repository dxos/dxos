//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Schema from 'effect/Schema';

import { Model } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { Principal } from '@dxos/permission';
import { Text } from '@dxos/schema';
import { Message, Task } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** Sends an event from inside a turn: to the session that runs it, or to a new one. */
const Send = Operation.make({
  meta: { key: DXN.make('com.example.operation.sendEvent'), name: 'Send', description: 'Sends an event.' },
  services: [Agent.Service, Process.ManagerService, Database.Service],
  input: Schema.Struct({ to: Schema.Literals(['self', 'new']), wait: Schema.optional(Schema.Boolean) }),
  output: Schema.String,
});

/** Delegates from inside a turn, on behalf of a session it names. */
const DelegateFor = Operation.make({
  meta: { key: DXN.make('com.example.operation.delegateFor'), name: 'Delegate for', description: 'Delegates.' },
  services: [Agent.Service, Database.Service],
  input: Schema.Struct({ caller: Schema.String }),
  output: Schema.String,
});

const handlers = OperationHandlerSet.make(
  DelegateFor.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ caller }) {
        const session = (yield* allSessions).find(({ name }) => name === caller);
        if (!session) {
          return 'not found';
        }
        const exit = yield* Agent.delegate(session, {
          target: { kind: 'session' },
          message: [{ _tag: 'text', text: 'Work.' }],
        }).pipe(Effect.exit);
        return Exit.isSuccess(exit) ? 'delegated' : 'refused';
      }),
    ),
  ),
  Send.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ to, wait }) {
        const exit = yield* Agent.sendEvent(
          {
            content: 'From inside the turn.',
            target: to === 'self' ? { kind: 'session', session: yield* Agent.currentSession } : { kind: 'new' },
          },
          { wait },
        ).pipe(Effect.exit);
        return Exit.isSuccess(exit) ? 'sent' : 'refused';
      }),
    ),
  ),
);

const SendSkill = Skill.make({
  key: 'org.dxos.skill.sendEvent',
  name: 'Send',
  tools: Skill.toolDefinitions({ operations: [Send, DelegateFor] }),
});

const TestLayer = (agent?: AgentService.Options) =>
  AssistantTestLayer({
    types: [Text.Text, Task.Task],
    agent,
    aiService: scriptedAiService(Array.from({ length: 8 }, () => ({ parts: [text('Acknowledged.')] }))),
  });

/** First turn sends an event, `to` as the tool takes it; later turns reply plainly. */
const SendingLayer = (to: 'self' | 'new', wait = false) =>
  AssistantTestLayer({
    operationHandlers: [handlers],
    skills: [SendSkill],
    aiService: scriptedAiService([
      { parts: [toolCall(Skill.toolName(Send), { to, wait })] },
      ...Array.from({ length: 4 }, () => ({ parts: [text('Acknowledged.')] })),
    ]),
  });

const makeSubject = Effect.suspend(() => Database.add(Obj.make(Text.Text, { content: 'subject' })));

const makeSession = Effect.fnUntraced(function* () {
  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  return yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
});

/** The prompts a session's conversation holds. */
const prompts = Effect.fnUntraced(function* (session: Agent.Session) {
  const history = yield* TrajectoryStore.history(yield* Database.load(session.feed));
  return history.filter(({ sender }) => sender.role === 'user').map((message) => Message.extractText(message));
});

const allSessions = Database.query(Filter.type(Agent.Session)).run;

describe('Agent.sendEvent', () => {
  it.effect(
    'reaches the session it names, and with `wait` returns once the turn has settled',
    Effect.fnUntraced(
      function* ({ expect }) {
        const session = yield* makeSession();
        const { sessions } = yield* Agent.sendEvent(
          { content: 'Hello.', target: { kind: 'session', session } },
          { wait: true },
        );
        expect(sessions.map(({ id }) => id)).toEqual([session.id]);
        const history = yield* TrajectoryStore.history(yield* Database.load(session.feed));
        expect(history.map((message) => Message.extractText(message)).filter(Boolean)).toEqual([
          'Hello.',
          'Acknowledged.',
        ]);
      },
      Effect.provide(TestLayer()),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'starts a new session, linked to what it is about',
    Effect.fnUntraced(
      function* ({ expect }) {
        const subject = yield* makeSubject;
        const { sessions } = yield* Agent.sendEvent(
          { content: 'Hello.', target: { kind: 'new', about: subject, name: 'Subject' } },
          { wait: true },
        );
        expect(sessions).toHaveLength(1);
        expect(sessions[0].name).toBe('Subject');
        expect(Agent.getCompanionSubject(sessions[0])?.id).toBe(subject.id);
        expect(yield* prompts(sessions[0])).toEqual(['Hello.']);

        // One about nothing goes in the caller's database.
        const { sessions: unrelated } = yield* Agent.sendEvent(
          { content: 'Hello.', target: { kind: 'new' } },
          { wait: true },
        );
        expect((yield* allSessions).map(({ id }) => id)).toContain(unrelated[0].id);
      },
      Effect.provide(TestLayer()),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'creates one session for an object, however many events arrive at once, and reuses it',
    Effect.fnUntraced(
      function* ({ expect }) {
        const object = yield* makeSubject;
        const send = (content: string) => Agent.sendEvent({ content, target: { kind: 'object', object } });
        yield* Effect.all([send('One.'), send('Two.')], { concurrency: 'unbounded' });
        const { sessions } = yield* Agent.sendEvent(
          { content: 'Three.', target: { kind: 'object', object } },
          { wait: true },
        );
        expect((yield* allSessions).map(({ id }) => id)).toEqual(sessions.map(({ id }) => id));
        expect([...(yield* prompts(sessions[0]))].sort()).toEqual(['One.', 'Three.', 'Two.']);
      },
      Effect.provide(TestLayer()),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect('delivers to every session the injected router names, and to none when it names none', (ctx) => {
    const { expect } = ctx;
    const routed: Agent.Session[] = [];
    return Effect.gen(function* () {
      const object = yield* makeSubject;
      const { sessions: none } = yield* Agent.sendEvent({ content: 'Drop.', target: { kind: 'object', object } });
      expect(none).toEqual([]);

      routed.push(yield* makeSession(), yield* makeSession());
      yield* Agent.sendEvent({ content: 'Hello.', target: { kind: 'object', object } }, { wait: true });
      expect(yield* Effect.forEach(routed, prompts)).toEqual([['Hello.'], ['Hello.']]);
    }).pipe(
      Effect.provide(
        TestLayer({
          router: { route: () => Effect.sync(() => routed.map((session) => ({ kind: 'session' as const, session }))) },
        }),
      ),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect('starts the host once, on the first event, and readies each session before its turn', (ctx) => {
    const { expect } = ctx;
    const host: string[] = [];
    return Effect.gen(function* () {
      const subject = yield* makeSubject;
      expect(host).toEqual([]);

      const send = (content: string) =>
        Agent.sendEvent({ content, target: { kind: 'object', object: subject } }, { wait: true });
      yield* send('One.');
      const { sessions } = yield* send('Two.');
      expect(host).toEqual(['start', 'create subject', 'prepare subject']);
      expect(sessions[0].name).toBe('Made by the host');

      const session = yield* makeSession();
      yield* Agent.sendEvent({ content: 'Hello.', target: { kind: 'session', session } }, { wait: true });
      expect(host.slice(3)).toEqual(['prepare nothing']);
    }).pipe(
      Effect.provide(
        TestLayer({
          onStart: Effect.sync(() => {
            host.push('start');
          }),
          createSession: Effect.fnUntraced(function* ({ about }) {
            host.push(`create ${label(about)}`);
            const feed = yield* Database.add(TrajectoryStore.makeFeed());
            // Left unsaved, as the chat a companion panel shows is: the service saves it.
            return Agent.makeSession({ feed: Ref.make(feed), name: 'Made by the host' });
          }),
          prepareSession: (_, about) =>
            Effect.sync(() => {
              host.push(`prepare ${label(about)}`);
            }),
        }),
      ),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect(
    'queues an event a turn sends to its own session behind that turn',
    Effect.fnUntraced(
      function* ({ expect }) {
        const session = yield* AgentService.createSession({ skills: [SendSkill] });
        yield* session.submitPrompt('Go.');
        yield* session.waitForCompletion();
        expect(yield* prompts(session.chat)).toEqual(['Go.', 'From inside the turn.']);
      },
      Effect.provide(SendingLayer('self')),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'refuses to wait for an event a turn sends to its own session',
    Effect.fnUntraced(
      function* ({ expect }) {
        const session = yield* AgentService.createSession({ skills: [SendSkill] });
        yield* session.submitPrompt('Go.');
        yield* session.waitForCompletion();
        expect(yield* prompts(session.chat)).toEqual(['Go.']);
      },
      Effect.provide(SendingLayer('self', true)),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect('does not take an event about an object to a session of something under it', (ctx) =>
    Effect.gen(function* () {
      const object = yield* makeSubject;
      const part = yield* Database.add(Obj.make(Text.Text, { [Obj.Parent]: object, content: 'part' }));
      const { sessions: ofPart } = yield* Agent.sendEvent({
        content: 'One.',
        target: { kind: 'object', object: part },
      });
      const { sessions } = yield* Agent.sendEvent(
        { content: 'Two.', target: { kind: 'object', object } },
        { wait: true },
      );
      ctx.expect(sessions[0].id).not.toBe(ofPart[0].id);
      ctx.expect(Obj.getParent(sessions[0])?.id).toBe(object.id);
    }).pipe(Effect.provide(TestLayer()), (effect) => TestHelpers.provideTestContext(effect, ctx)),
  );

  it.effect('sends nothing when the host fails to start, and starts it again for the next event', (ctx) => {
    const { expect } = ctx;
    let attempts = 0;
    return Effect.gen(function* () {
      const session = yield* makeSession();
      const send = (content: string) =>
        Agent.sendEvent({ content, target: { kind: 'session', session } }, { wait: true });
      expect(Exit.isFailure(yield* Effect.exit(send('One.')))).toBe(true);
      yield* send('Two.');
      yield* send('Three.');
      expect(yield* prompts(session)).toEqual(['Two.', 'Three.']);
      expect(attempts).toBe(2);
    }).pipe(
      Effect.provide(
        TestLayer({
          onStart: Effect.suspend(() => (++attempts === 1 ? Effect.die(new Error('not started')) : Effect.void)),
        }),
      ),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect('runs the next turn where the session was moved to, and leaves its process alone until then', (ctx) => {
    const { expect } = ctx;
    return Effect.gen(function* () {
      const session = yield* makeSession();
      const send = (content: string) =>
        Agent.sendEvent({ content, target: { kind: 'session', session } }, { wait: true });
      yield* send('One.');

      Obj.update(session, (session) => {
        session.remote = true;
      });
      yield* Agent.running(session);
      // No EDGE here, so a turn that goes there fails.
      expect(Exit.isFailure(yield* Effect.exit(send('Two.')))).toBe(true);

      Obj.update(session, (session) => {
        session.remote = false;
      });
      yield* send('Three.');
      expect(yield* prompts(session)).toEqual(['One.', 'Three.']);
    }).pipe(
      Effect.provide(TestLayer({ sessionOptions: (session) => ({ location: Agent.sessionLocation(session) }) })),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect('readies the session a task is assigned to for that task', (ctx) => {
    const { expect } = ctx;
    const host: string[] = [];
    return Effect.gen(function* () {
      const task = yield* Database.add(Task.make({ title: 'Book the venue' }));
      const session = yield* makeSession();
      Obj.update(session, (session) => {
        session.tasks = [Ref.make(task)];
      });
      yield* Database.flush();
      const { sessions } = yield* Agent.sendEvent(
        { content: 'Hello.', target: { kind: 'object', object: task } },
        { wait: true },
      );
      expect(sessions.map(({ id }) => id)).toEqual([session.id]);
      expect(host).toEqual(['Book the venue']);
    }).pipe(
      Effect.provide(
        TestLayer({
          prepareSession: (_, about) =>
            Effect.sync(() => {
              host.push(label(about));
            }),
        }),
      ),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect('keeps the location a session was opened with when its model changes', (ctx) => {
    const { expect } = ctx;
    return Effect.gen(function* () {
      const session = yield* makeSession();
      Obj.update(session, (session) => {
        session.remote = true;
      });
      yield* Agent.open(session, { location: 'local' });
      const send = (content: string) =>
        Agent.sendEvent({ content, target: { kind: 'session', session } }, { wait: true });
      yield* send('One.');
      Obj.update(session, (session) => {
        session.session = { ...session.session, model: Model.claudeSonnet5.id };
      });
      // No EDGE here, so a turn that goes there fails.
      yield* send('Two.');
      expect(yield* prompts(session)).toEqual(['One.', 'Two.']);
    }).pipe(
      Effect.provide(TestLayer({ sessionOptions: (session) => ({ location: Agent.sessionLocation(session) }) })),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  it.effect('keeps the restrictions of an open that a lookup overlaps', (ctx) => {
    const { expect } = ctx;
    let resolved = 0;
    return Effect.gen(function* () {
      const session = yield* makeSession();
      const opening = yield* Agent.open(session, {
        authority: {
          principal: Principal.process('process://local/restricted'),
          grants: [],
          withhold: ['destructive'],
        },
      }).pipe(Effect.forkChild);
      // The options are resolved right before the process is spawned, so the lookup starts while the open is under way.
      while (resolved === 0) {
        yield* Effect.yieldNow;
      }
      yield* Agent.running(session);
      yield* Fiber.join(opening);

      yield* Agent.terminate(session);
      yield* Agent.sendEvent({ content: 'Hello.', target: { kind: 'session', session } }, { wait: true });
      const manager = yield* Process.ManagerService;
      const live = (yield* manager.processTree).filter(({ state }) => !Process.isTerminal(state));
      expect(live.map(({ authorities }) => authorities?.at(-1)?.withhold)).toEqual([['destructive']]);
    }).pipe(
      Effect.provide(
        TestLayer({
          sessionOptions: () => {
            resolved++;
            return { location: 'local' };
          },
        }),
      ),
      (effect) => TestHelpers.provideTestContext(effect, ctx),
    );
  });

  for (const { caller, count } of [
    { caller: 'other', count: 2 },
    { caller: 'self', count: 3 },
  ]) {
    it.effect(
      `lets a turn delegate only as its own session: ${caller}`,
      Effect.fnUntraced(
        function* ({ expect }) {
          const session = yield* AgentService.createSession({ skills: [SendSkill] });
          Obj.update(session.chat, (chat) => {
            chat.name = 'self';
          });
          const other = yield* makeSession();
          Obj.update(other, (other) => {
            other.name = 'other';
          });
          yield* Database.flush();
          yield* session.submitPrompt('Go.');
          yield* session.waitForCompletion();
          expect(yield* allSessions).toHaveLength(count);
        },
        Effect.provide(
          AssistantTestLayer({
            operationHandlers: [handlers],
            skills: [SendSkill],
            aiService: scriptedAiService([
              { parts: [toolCall(Skill.toolName(DelegateFor), { caller })] },
              ...Array.from({ length: 4 }, () => ({ parts: [text('Acknowledged.')] })),
            ]),
          }),
        ),
        TestHelpers.provideTestContext,
      ),
    );
  }

  for (const { to, received } of [
    { to: 'new', received: ['Go.'] },
    { to: 'self', received: ['Go.', 'From inside the turn.'] },
  ] as const) {
    it.effect(
      `lets a restricted session reach only itself: ${to}`,
      Effect.fnUntraced(
        function* ({ expect }) {
          const session = yield* AgentService.createSession({
            skills: [SendSkill],
            authority: {
              principal: Principal.process('process://local/restricted'),
              grants: [],
              withhold: ['destructive'],
            },
          });
          yield* session.submitPrompt('Go.');
          yield* session.waitForCompletion();
          expect(yield* prompts(session.chat)).toEqual(received);
          expect((yield* allSessions).map(({ id }) => id)).toEqual([session.chat.id]);
        },
        Effect.provide(SendingLayer(to)),
        TestHelpers.provideTestContext,
      ),
    );
  }
});

const label = (object: Obj.Unknown | undefined): string =>
  Obj.instanceOf(Text.Text, object)
    ? object.content
    : Obj.instanceOf(Task.Task, object)
      ? (object.title ?? '')
      : 'nothing';
