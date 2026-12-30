//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { TrajectoryStore } from '@dxos/assistant';
import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { type Database, type Feed } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

/** The model the seeded session's turns name. */
export const SEEDED_MODEL = DXN.make('com.anthropic.model.claude-opus-5.default');

/** The threads {@link seedSessionThreads} opens beside main. */
export type SeededThreads = {
  /** A light thread that finished and joined main. */
  readonly light: Trajectory.ThreadId;
  /** A subagent's thread, still open. */
  readonly fresh: Trajectory.ThreadId;
};

const text = (value: string): ContentBlock.Any => ({ _tag: 'text', text: value });

const stats = (inputTokens: number, outputTokens: number, cacheReadTokens: number): ContentBlock.Any => ({
  _tag: 'stats',
  model: 'claude-opus-5',
  usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens, cacheReadTokens },
});

const prompt = (value: string) => Message.make({ sender: 'user', blocks: [text(value)] });

const reply = (...blocks: ContentBlock.Any[]) => Message.make({ sender: 'assistant', blocks });

/**
 * Writes a session as the harness does: a turn on main that calls a tool, a second one beside which a light thread
 * answers another prompt and a subagent starts, then a prompt still queued and an alarm still set.
 */
export const seedSessionThreads = Effect.fnUntraced(function* (
  feed: Feed.Feed,
): Effect.fn.Return<SeededThreads, never, Database.Service> {
  yield* TrajectoryStore.turn(feed, { prompt: prompt('What is in the garden?'), model: SEEDED_MODEL }, (write) =>
    Effect.gen(function* () {
      yield* write([
        reply(
          { _tag: 'toolCall', toolCallId: 'call-1', name: 'list-plants', input: '{}', providerExecuted: false },
          stats(1_000, 40, 0),
        ),
      ]);
      yield* write([
        reply({
          _tag: 'toolResult',
          toolCallId: 'call-1',
          name: 'list-plants',
          result: '["fern","rose"]',
          providerExecuted: false,
        }),
      ]);
      yield* write([reply(text('A fern and a rose.'), stats(1_100, 60, 900))]);
    }),
  );

  const threads = yield* TrajectoryStore.turn(
    feed,
    { prompt: prompt('Write a watering plan.'), model: SEEDED_MODEL },
    (write) =>
      Effect.gen(function* () {
        const light = yield* TrajectoryStore.openLightThread(feed, { purpose: 'Check the weather' });
        yield* TrajectoryStore.turn(
          feed,
          { prompt: prompt('Will it rain tomorrow?'), model: SEEDED_MODEL, thread: light },
          (write) => write([reply(text('Rain is likely in the morning.'), stats(1_200, 20, 1_000))]),
        );
        yield* TrajectoryStore.mergeThread(feed, light);

        const fresh = yield* TrajectoryStore.delegate(feed, {
          task: 'Research how much water a fern needs.',
          purpose: 'Research ferns',
        });
        const { state } = yield* TrajectoryStore.load(feed, Reducer.thread);
        const task = state.items.find((item) => item.thread === fresh);
        if (task) {
          yield* TrajectoryStore.turn(
            feed,
            {
              prompt: prompt('Research how much water a fern needs.'),
              source: { message: task.id },
              model: SEEDED_MODEL,
              thread: fresh,
            },
            (write) => write([reply(text('Ferns want moist soil at all times.'), stats(300, 30, 0))]),
          );
        }
        yield* write([reply(text('Water the fern daily and the rose weekly.'), stats(1_300, 80, 1_100))]);
        return { light, fresh };
      }),
  );

  yield* TrajectoryStore.append(feed, [
    Trajectory.make({
      payload: { _tag: 'alarmSet', wakeAt: Date.UTC(2030, 0, 1), message: 'Check the soil.' },
      sender: { role: 'assistant' },
    }),
    Trajectory.make({
      payload: { _tag: 'message', blocks: [text('Now order the seeds.')] },
      sender: { role: 'user' },
    }),
  ]);
  return threads;
});
