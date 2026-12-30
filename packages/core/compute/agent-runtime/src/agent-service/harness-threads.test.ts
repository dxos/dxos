//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Stream from 'effect/Stream';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import {
  Alarm,
  Harness,
  Lanes,
  type MakeTurnProducer,
  SessionStore,
  TrajectoryStore,
  type TurnRequest,
} from '@dxos/assistant';
import { storageServiceLayer } from '@dxos/compute-runtime';
import * as Cancellation from '@dxos/compute/Cancellation';
import * as Reducer from '@dxos/compute/Reducer';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { type ContentBlock, Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

/** Messages one thread sends another, at the moments a real model cannot be held at: turns here are plain effects. */

const host: Harness.Host = {
  spawnChild: () => Effect.die(new Error('no child expected')),
  awaitChild: () => Effect.fail(new Harness.ChildGoneError()),
  stopChild: () => Effect.void,
};

const promptText = (prompt: TurnRequest['prompt']): string =>
  typeof prompt === 'string'
    ? prompt
    : prompt.flatMap((block: ContentBlock.Any) => (block._tag === 'text' ? [block.text] : [])).join(' ');

type Append = Parameters<Parameters<typeof TrajectoryStore.turn>[2]>[0];

type Turn = (request: TurnRequest, feed: Feed.Feed, append: Append) => Effect.Effect<void, never, Database.Service>;

/** A producer that runs `turn` for each request, recording what it was asked in `asked`. */
const scripted =
  (asked: string[], turn: Turn): MakeTurnProducer =>
  ({ feed }) =>
    Effect.succeed({
      getSkills: () => [],
      runTurn: (request: TurnRequest) => {
        asked.push(promptText(request.prompt));
        const prompt = Message.make({
          sender: { role: 'user' },
          blocks: typeof request.prompt === 'string' ? [{ _tag: 'text', text: request.prompt }] : [...request.prompt],
        });
        return TrajectoryStore.turn(feed, { prompt, source: request.source, thread: request.thread }, (append) =>
          turn(request, feed, append).pipe(Effect.as([])),
        );
      },
    });

const callTool = (request: TurnRequest, name: string, input: Record<string, string | boolean>) =>
  request.toolkit === undefined
    ? Effect.die(new Error('the turn has no thread tools'))
    : request.toolkit.handlers.pipe(
        Effect.flatMap((toolkit) => toolkit.handle(name, input)),
        Effect.flatMap(Stream.runLast),
        Effect.orDie,
      );

/** The id of the lane that opened first. */
const firstLane = (feed: Feed.Feed) =>
  Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) => String(state.lanes[0].id));

/** The id of the lane that answers the prompt `purpose`. */
const laneOf = (feed: Feed.Feed, purpose: string) =>
  Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) =>
    String(state.lanes.find((lane) => lane.purpose === purpose)?.id),
  );

/** The id of the turn running on main. */
const mainTurn = (feed: Feed.Feed) =>
  Effect.map(TrajectoryStore.load(feed, Reducer.thread), ({ state }) =>
    String(state.lanes.find((lane) => lane.kind === 'turn' && lane.status === 'running')?.id),
  );

/**
 * The conversation's database with its next append held back until `land`: one that `lags` is acknowledged at once and
 * readable late, as with an index that trails the write; else the writer waits for it.
 */
const holdAppend = (db: Database.Database, lags: boolean) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let landed: Promise<void> = Promise.resolve();
  const service = Database.makeService(
    new Proxy(db, {
      get: (target, key) => {
        if (key === 'appendToFeed') {
          return (...args: Parameters<Database.Database['appendToFeed']>) => {
            landed = held.then(() => target.appendToFeed(...args));
            return lags ? Promise.resolve() : landed;
          };
        }
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }),
  );
  const land = Effect.promise(() => {
    release();
    return landed;
  });
  return { service, land };
};

const makeConversation = Effect.gen(function* () {
  const { db } = yield* Database.Service;
  const session = yield* AgentService.createSession();
  const storage = storageServiceLayer(yield* KeyValueStore.KeyValueStore, 'harness/');
  const services = yield* Effect.context<Exclude<Harness.Services, StorageService.StorageService>>();
  const provide = <A, E>(effect: Effect.Effect<A, E, Harness.Services>, database = Database.makeService(db)) =>
    effect.pipe(
      Effect.provideService(StorageService.StorageService, storage),
      Effect.provideService(Database.Service, database),
      Effect.provide(services),
      Effect.orDie,
    );
  /** A harness on the conversation; a second one stands for the process that resumes it. */
  const open = (options: Pick<Harness.HarnessOptions, 'makeTurnProducer' | 'threading'>) =>
    Effect.map(provide(Harness.make({ chat: session.chat, feed: session.feed, host, ...options })), (harness) => ({
      submit: (content: string, database?: Database.Service['Service']) =>
        provide(
          harness.submit({
            message: Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: content }] }),
          }),
          database,
        ),
      run: provide(harness.run()),
      stop: provide(harness.stop),
      close: provide(harness.close),
    }));
  return { db, feed: session.feed, open };
});

const layer = () =>
  AssistantTestLayer({ types: [Alarm.Alarm], aiService: ScriptedLanguageModel.scriptedAiService([]) });

describe('Harness threads', () => {
  it.live(
    'a message a stopped thread took up but never read runs in a turn of its own',
    Effect.fnUntraced(
      function* (_) {
        const sent = yield* Deferred.make<void>();
        const taken = yield* Deferred.make<void>();
        const asked: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              if (text === 'main') {
                // Stopped between taking the message up and recording that it was read.
                yield* Deferred.await(sent);
                expect(yield* request.steer ?? Effect.succeed([])).toHaveLength(1);
                yield* Deferred.succeed(taken, undefined);
                return yield* Effect.never;
              } else if (text === 'other') {
                const thread = yield* firstLane(feed);
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'heads up' });
                yield* Deferred.succeed(sent, undefined);
                yield* Deferred.await(taken);
                yield* callTool(request, Lanes.THREAD_STOP, { thread });
              }
            }),
          ),
        });
        yield* agent.submit('main');
        yield* agent.submit('other');
        const wake = yield* agent.run;
        expect(asked).toEqual(['main', 'other', 'Message from another thread: heads up']);
        expect(wake.settled).toBe(true);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  for (const [title, when, readAtStop] of [
    ['read at once', 'now', false],
    ['read as it is stopped', 'now', true],
    ['read after its own', 'after', false],
  ] as const) {
    it.live(
      `stopping a thread returns the request it had taken over (${title})`,
      Effect.fnUntraced(
        function* (_) {
          const handed = yield* Deferred.make<void>();
          const read = yield* Deferred.make<void>();
          const asked: string[] = [];
          let answer = '';
          const { open } = yield* makeConversation;
          const agent = yield* open({
            threading: {},
            makeTurnProducer: scripted(asked, (request, feed, append) =>
              Effect.gen(function* () {
                const text = promptText(request.prompt);
                if (text === 'main') {
                  yield* Deferred.await(handed);
                  if (when === 'after') {
                    return;
                  }
                  const messages = yield* request.steer ?? Effect.succeed([]);
                  const consume = append(messages, { steered: new Set(messages.map((message) => message.id)) });
                  if (!readAtStop) {
                    yield* consume;
                  }
                  yield* Deferred.succeed(read, undefined);
                  const runtime = yield* Effect.context<Database.Service>();
                  return yield* Effect.never.pipe(
                    Effect.onInterrupt(() => (readAtStop ? consume.pipe(Effect.provide(runtime)) : Effect.void)),
                  );
                } else if (text === 'paint it') {
                  const thread = yield* firstLane(feed);
                  yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', when, finish: true });
                  yield* Deferred.succeed(handed, undefined);
                } else if (text === 'stop') {
                  yield* Deferred.await(read);
                  answer = JSON.stringify(
                    yield* callTool(request, Lanes.THREAD_STOP, { thread: yield* mainTurn(feed) }),
                  );
                } else {
                  yield* Deferred.succeed(read, undefined);
                  return yield* Effect.never;
                }
              }),
            ),
          });
          yield* agent.submit('main');
          yield* agent.submit('paint it');
          yield* agent.submit('stop');
          const wake = yield* agent.run;
          expect(answer).toContain('is stopped');
          expect(answer).toContain('paint it');
          expect(wake.settled).toBe(true);
        },
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }

  it.live(
    'of two threads that stop another one, one gets the request it had taken over',
    Effect.fnUntraced(
      function* (_) {
        const handed = yield* Deferred.make<void>();
        const read = yield* Deferred.make<void>();
        const asked: string[] = [];
        const answers: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed, append) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              if (text === 'main') {
                yield* Deferred.await(handed);
                const messages = yield* request.steer ?? Effect.succeed([]);
                yield* append(messages, { steered: new Set(messages.map((message) => message.id)) });
                yield* Deferred.succeed(read, undefined);
                // Slow to end, so that both calls find it running.
                return yield* Effect.never.pipe(Effect.onInterrupt(() => Effect.sleep(500)));
              } else if (text === 'paint it') {
                const thread = yield* firstLane(feed);
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', finish: true });
                yield* Deferred.succeed(handed, undefined);
              } else {
                yield* Deferred.await(read);
                const answer = yield* callTool(request, Lanes.THREAD_STOP, { thread: yield* firstLane(feed) });
                answers.push(JSON.stringify(answer));
              }
            }),
          ),
        });
        yield* agent.submit('main');
        yield* agent.submit('paint it');
        yield* agent.submit('stop');
        yield* agent.submit('stop too');
        yield* agent.run;
        expect(answers.map((answer) => answer.includes('is stopped'))).toEqual([true, true]);
        expect(answers.filter((answer) => answer.includes('paint it'))).toHaveLength(1);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a thread that hands its request over passes on the one it had taken over',
    Effect.fnUntraced(
      function* (_) {
        const handed = yield* Deferred.make<void>();
        const opened = yield* Deferred.make<void>();
        const passed = yield* Deferred.make<void>();
        const asked: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed, append) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              if (text === 'main') {
                yield* Deferred.await(handed);
                yield* Deferred.await(opened);
                const messages = yield* request.steer ?? Effect.succeed([]);
                yield* append(messages, { steered: new Set(messages.map((message) => message.id)) });
                const thread = yield* laneOf(feed, 'taker');
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', when: 'after', finish: true });
                yield* Deferred.succeed(passed, undefined);
              } else if (text === 'paint it') {
                const thread = yield* firstLane(feed);
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', finish: true });
                yield* Deferred.succeed(handed, undefined);
              } else if (text === 'taker') {
                yield* Deferred.succeed(opened, undefined);
                yield* Deferred.await(passed);
              }
            }),
          ),
        });
        yield* agent.submit('main');
        yield* agent.submit('paint it');
        yield* agent.submit('taker');
        yield* agent.run;
        const last = asked.at(-1);
        expect(asked).toHaveLength(4);
        expect(last).toContain('main');
        expect(last).toContain('paint it');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a thread that stops another one passes on the requests it got from it',
    Effect.fnUntraced(
      function* (_) {
        const handed = yield* Deferred.make<void>();
        const read = yield* Deferred.make<void>();
        const opened = yield* Deferred.make<void>();
        const passed = yield* Deferred.make<void>();
        const asked: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed, append) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              if (text === 'main') {
                yield* Deferred.await(read);
                yield* Deferred.await(opened);
                yield* callTool(request, Lanes.THREAD_STOP, { thread: yield* laneOf(feed, 'victim') });
                const thread = yield* laneOf(feed, 'taker');
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', when: 'after', finish: true });
                yield* Deferred.succeed(passed, undefined);
              } else if (text === 'victim') {
                yield* Deferred.await(handed);
                const messages = yield* request.steer ?? Effect.succeed([]);
                yield* append(messages, { steered: new Set(messages.map((message) => message.id)) });
                yield* Deferred.succeed(read, undefined);
                return yield* Effect.never;
              } else if (text === 'paint it') {
                const thread = yield* laneOf(feed, 'victim');
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', finish: true });
                yield* Deferred.succeed(handed, undefined);
              } else if (text === 'taker') {
                yield* Deferred.succeed(opened, undefined);
                yield* Deferred.await(passed);
              }
            }),
          ),
        });
        for (const text of ['main', 'victim', 'paint it', 'taker']) {
          yield* agent.submit(text);
        }
        yield* agent.run;
        expect(asked).toHaveLength(5);
        expect(asked.at(-1)).toContain('main');
        expect(asked.at(-1)).toContain('paint it');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a turn that a message began hands over what the message said',
    Effect.fnUntraced(
      function* (_) {
        const opened = yield* Deferred.make<void>();
        const passed = yield* Deferred.make<void>();
        const asked: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              const thread = yield* laneOf(feed, 'taker');
              if (text === 'main') {
                yield* Deferred.await(opened);
              } else if (text === 'taker') {
                const main = yield* mainTurn(feed);
                yield* callTool(request, Lanes.THREAD_SEND, { thread: main, message: 'paint it', when: 'after' });
                yield* Deferred.succeed(opened, undefined);
                yield* Deferred.await(passed);
              } else if (!text.includes('yours')) {
                yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'yours', when: 'after', finish: true });
                yield* Deferred.succeed(passed, undefined);
              }
            }),
          ),
        });
        yield* agent.submit('main');
        yield* agent.submit('taker');
        yield* agent.run;
        expect(asked).toHaveLength(4);
        expect(asked.at(-1)).toContain('paint it');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a message between threads that stop withdrew reaches no later turn',
    Effect.fnUntraced(
      function* (_) {
        const sent = yield* Deferred.make<void>();
        const asked: string[] = [];
        const steered: string[] = [];
        const { open } = yield* makeConversation;
        const agent = yield* open({
          threading: {},
          makeTurnProducer: scripted(asked, (request, feed) =>
            Effect.gen(function* () {
              const text = promptText(request.prompt);
              if (text === 'main') {
                return yield* Effect.never;
              } else if (text === 'other') {
                yield* callTool(request, Lanes.THREAD_SEND, { thread: yield* firstLane(feed), message: 'heads up' });
                yield* Deferred.succeed(sent, undefined);
                return yield* Effect.never;
              } else {
                const messages = yield* request.steer ?? Effect.succeed([]);
                steered.push(...messages.map((message) => Message.extractText(message)));
              }
            }),
          ),
        });
        yield* agent.submit('main');
        yield* agent.submit('other');
        const running = yield* Effect.forkChild(agent.run);
        yield* Deferred.await(sent);
        yield* agent.stop;
        yield* Fiber.join(running);

        yield* agent.submit('next');
        yield* agent.run;
        expect(asked).toEqual(['main', 'other', 'next']);
        expect(steered).toEqual([]);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    "a message to another agent's thread stays that agent's after a restart, and no other agent may stop the thread",
    Effect.fnUntraced(
      function* (_) {
        const sent = yield* Deferred.make<void>();
        const refused = yield* Deferred.make<string>();
        const own: string[] = [];
        const claude: string[] = [];
        let restarted = false;
        const { open } = yield* makeConversation;
        const options = {
          makeTurnProducer: scripted(own, (request, feed) =>
            Effect.gen(function* () {
              if (!restarted) {
                const answer = yield* callTool(request, Lanes.THREAD_STOP, { thread: yield* firstLane(feed) });
                yield* Deferred.succeed(refused, JSON.stringify(answer));
              }
            }),
          ),
          threading: {
            tenants: [
              {
                name: 'claude',
                makeTurnProducer: scripted(claude, (request, feed) =>
                  Effect.gen(function* () {
                    if (restarted) {
                      return;
                    }
                    if (promptText(request.prompt).includes('follow')) {
                      const thread = yield* firstLane(feed);
                      yield* callTool(request, Lanes.THREAD_SEND, { thread, message: 'heads up', when: 'after' });
                      yield* Deferred.succeed(sent, undefined);
                    }
                    return yield* Effect.never;
                  }),
                ),
              },
            ],
          },
        };
        const agent = yield* open(options);
        yield* agent.submit('@claude work');
        yield* agent.submit('@claude follow');
        yield* agent.submit('stop that');
        const running = yield* Effect.forkChild(agent.run);
        yield* Deferred.await(sent);
        expect(yield* Deferred.await(refused)).toContain('belongs to another agent');
        yield* Fiber.interrupt(running);
        yield* agent.close;

        restarted = true;
        claude.length = 0;
        own.length = 0;
        const resumed = yield* open(options);
        yield* resumed.run;
        expect(claude).toContain('Message from another thread: heads up');
        expect(own).not.toContain('Message from another thread: heads up');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  for (const [title, lags] of [
    ['a prompt the read does not show yet', true],
    ['a prompt whose write is still in flight', false],
  ] as const) {
    it.live(
      `${title} is still owed a turn once the one before it has run`,
      Effect.fnUntraced(
        function* (_) {
          const asked: string[] = [];
          const { db, open } = yield* makeConversation;
          const agent = yield* open({ threading: {}, makeTurnProducer: scripted(asked, () => Effect.void) });
          const { service, land } = holdAppend(db, lags);
          yield* agent.submit('first');
          const second = yield* Effect.forkChild(agent.submit('second', service), { startImmediately: true });
          if (lags) {
            yield* Fiber.join(second);
          }

          const wake = yield* agent.run;
          expect(asked).toEqual(['first']);
          // Settled, the process would end; with no wake, nothing would look for the prompt again.
          expect(wake.settled).toBe(false);
          expect(wake.at).toBeDefined();

          yield* land;
          yield* Fiber.join(second);
          yield* agent.run;
          expect(asked).toEqual(['first', 'second']);
        },
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }

  for (const [title, lags] of [
    ['a prompt the read does not show yet', true],
    ['a prompt whose write is still in flight', false],
  ] as const) {
    it.live(
      `a stop withdraws ${title}`,
      Effect.fnUntraced(
        function* (_) {
          const asked: string[] = [];
          const { db, feed, open } = yield* makeConversation;
          const agent = yield* open({ threading: {}, makeTurnProducer: scripted(asked, () => Effect.void) });
          const { service, land } = holdAppend(db, lags);
          const stopped = yield* Effect.forkChild(agent.submit('stopped', service), { startImmediately: true });
          if (lags) {
            yield* Fiber.join(stopped);
          }
          expect(yield* agent.stop).toHaveLength(1);

          yield* land;
          yield* Fiber.join(stopped);
          yield* agent.run;
          expect(asked).toEqual([]);
          expect(yield* new SessionStore().loadQueued(feed)).toEqual([]);
          yield* agent.submit('next');
          yield* agent.run;
          expect(asked).toEqual(['next']);
        },
        Effect.provide(layer()),
        TestHelpers.provideTestContext,
      ),
      { timeout: 30_000 },
    );
  }

  it.live(
    'a prompt whose write is in flight when the person stops the process is not left for the next one',
    Effect.fnUntraced(
      function* (_) {
        const asked: string[] = [];
        const person = new AbortController();
        const { db, feed, open } = yield* makeConversation.pipe(
          Effect.provideService(Cancellation.Service, { signal: person.signal }),
        );
        const agent = yield* open({ threading: {}, makeTurnProducer: scripted(asked, () => Effect.void) });
        const { service, land } = holdAppend(db, false);
        const submitting = yield* Effect.forkChild(agent.submit('stopped', service), { startImmediately: true });
        person.abort();
        yield* Fiber.interrupt(submitting);
        yield* agent.close;

        yield* land;
        yield* untilWithdrawn(feed);
        expect(yield* new SessionStore().loadQueued(feed)).toEqual([]);
        const events = yield* TrajectoryStore.read(feed);
        expect(events.map(({ payload }) => payload._tag)).toEqual(['message', 'promptCancel']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a stopped prompt that never becomes readable stops waking the agent',
    Effect.fnUntraced(
      function* (_) {
        const asked: string[] = [];
        const { db, open } = yield* makeConversation;
        const agent = yield* open({ threading: {}, makeTurnProducer: scripted(asked, () => Effect.void) });
        yield* agent.submit('lost', holdAppend(db, true).service);
        yield* agent.stop;

        let wakes = 0;
        for (let wake = yield* agent.run; wake.at !== undefined; wake = yield* agent.run) {
          wakes++;
          expect(wakes).toBeLessThan(50);
        }
        expect(wakes).toBeGreaterThan(0);
        yield* agent.submit('next');
        yield* agent.run;
        expect(asked).toEqual(['next']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a prompt that never becomes readable stops waking the agent',
    Effect.fnUntraced(
      function* (_) {
        const asked: string[] = [];
        const { db, open } = yield* makeConversation;
        const agent = yield* open({ threading: {}, makeTurnProducer: scripted(asked, () => Effect.void) });
        yield* agent.submit('first');
        yield* agent.submit('lost', holdAppend(db, true).service);

        let wakes = 0;
        for (let wake = yield* agent.run; wake.at !== undefined; wake = yield* agent.run) {
          wakes++;
          expect(wakes).toBeLessThan(50);
        }
        expect(wakes).toBeGreaterThan(0);
        expect(asked).toEqual(['first']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

/** Waits until the feed holds the withdrawal of a prompt. */
const untilWithdrawn = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const withdrawn = yield* Deferred.make<void>();
  const events = yield* Feed.query(feed, Filter.type(Trajectory.Event), { branches: 'all' });
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      events.subscribe(
        () => {
          if (events.results.some(({ payload }) => payload._tag === 'promptCancel')) {
            Deferred.doneUnsafe(withdrawn, Effect.void);
          }
        },
        { fire: true },
      ),
    ),
    (unsubscribe) => Effect.sync(unsubscribe),
  );
  yield* Deferred.await(withdrawn);
}, Effect.scoped);
