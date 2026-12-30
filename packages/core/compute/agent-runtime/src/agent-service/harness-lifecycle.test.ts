//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, Harness, SessionStore, TrajectoryStore } from '@dxos/assistant';
import { storageServiceLayer } from '@dxos/compute-runtime';
import * as StorageService from '@dxos/compute/StorageService';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** A host with no children: these conversations call no tools. */
const host: Harness.Host = {
  spawnChild: () => Effect.die(new Error('no child expected')),
  awaitChild: () => Effect.fail(new Harness.ChildGoneError()),
  stopChild: () => Effect.void,
};

const prompt = (content: string) => ({
  message: Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: content }] }),
});

/** A harness on a fresh conversation, stepped by the test in place of a process. */
const makeHarness = Effect.fnUntraced(function* ({
  delegationStrategy,
  extensions,
}: Pick<Harness.HarnessOptions, 'delegationStrategy' | 'extensions'> = {}) {
  const session = yield* AgentService.createSession();
  // The cells a process would be given, here for the one harness of the test.
  const storage = storageServiceLayer(yield* KeyValueStore.KeyValueStore, 'harness/');
  const services = yield* Effect.context<Exclude<Harness.Services, StorageService.StorageService>>();
  const provide = <A, E>(effect: Effect.Effect<A, E, Harness.Services>) =>
    effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.orDie);
  const harness = yield* provide(
    Harness.make({ chat: session.chat, feed: session.feed, host, delegationStrategy, extensions }),
  );
  return {
    feed: session.feed,
    submit: (input: Harness.Input) => provide(harness.submit(input)),
    run: (limits?: Harness.RunLimits) => provide(harness.run(limits)),
    stop: provide(harness.stop),
    close: provide(harness.close),
    exitOf: <A>(effect: Effect.Effect<A, Harness.HarnessClosedError, Harness.Services>) =>
      effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.exit),
    harness,
  };
});

/** The model's replies in the order it gave them; a turn's closing message has no text and is left out. */
const replies = (feed: Parameters<typeof TrajectoryStore.history>[0]) =>
  Effect.map(TrajectoryStore.history(feed), (messages) =>
    messages
      .filter((message) => message.sender.role === 'assistant')
      .map((message) => Message.extractText(message))
      .filter((reply) => reply.length > 0),
  );

const layer = () =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    aiService: scriptedAiService(Array.from({ length: 8 }, (_, index) => ({ parts: [text(`Reply ${index + 1}.`)] }))),
  });

describe('Harness lifecycle', () => {
  it.effect(
    'an extension is asked what to restate as a method of its own',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness({
          extensions: [
            {
              name: 'self',
              restate() {
                return Effect.succeed([`I am ${this.name}.`]);
              },
            },
          ],
        });
        yield* agent.submit(prompt('first'));
        yield* agent.run();
        const texts = (yield* TrajectoryStore.history(agent.feed)).map((message) => Message.extractText(message));
        expect(texts.some((text) => text.includes('I am self.'))).toBe(true);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'submit runs no turn, and run takes entries until none is due',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness();
        const { feed } = agent;
        const queued = yield* agent.submit(prompt('first'));
        expect(queued.at).toBeDefined();
        expect(queued.settled).toBe(false);
        yield* agent.submit(prompt('second'));
        expect(yield* replies(feed)).toEqual([]);

        const wake = yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
        expect(wake).toEqual({ settled: true });
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a prompt that lands as a turn ends is due at once, not at the alarm set for later',
    Effect.fnUntraced(
      function* (_) {
        let landing: Effect.Effect<unknown> = Effect.void;
        // Asked once the turn has ended and the queue was read.
        const agent = yield* makeHarness({
          delegationStrategy: {
            reconcile: () => Effect.suspend(() => landing).pipe(Effect.as([])),
            onComplete: () => Effect.void,
          },
        });
        const { feed } = agent;
        yield* new SessionStore().setAlarm(feed, {
          wakeAt: (yield* Clock.currentTimeMillis) + 60 * 60_000,
          message: 'much later',
        });
        yield* agent.submit(prompt('first'));
        landing = Effect.suspend(() => {
          landing = Effect.void;
          return agent.submit(prompt('second'));
        });

        const wake = yield* agent.run({ steps: 1 });
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
        expect(wake.at).toBeLessThanOrEqual(yield* Clock.currentTimeMillis);
        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a step limit ends run between entries and answers when to call again',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness();
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        yield* agent.submit(prompt('second'));

        const limited = yield* agent.run({ steps: 1 });
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
        expect(limited.at).toBeDefined();
        expect(limited.settled).toBe(false);

        const wake = yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
        expect(wake).toEqual({ settled: true });
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'stop withdraws what no turn has taken, and the harness takes the next prompt',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness();
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        yield* agent.submit(prompt('second'));

        const withdrawn = yield* agent.stop;
        expect(withdrawn).toHaveLength(2);
        expect((yield* new SessionStore().loadPending(feed)).pendingMessages).toEqual([]);
        yield* agent.run();
        expect(yield* replies(feed)).toEqual([]);

        yield* agent.submit(prompt('third'));
        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'every call after close fails',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness();
        yield* agent.close;
        const exit = yield* agent.exitOf(agent.harness.submit(prompt('late')));
        expect(Exit.isFailure(exit)).toBe(true);
        expect(Exit.isFailure(yield* agent.exitOf(agent.harness.run()))).toBe(true);
        // Closing twice is not a call on a closed harness: it has nothing left to release.
        yield* agent.close;
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
