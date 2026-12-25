//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Queue from 'effect/Queue';
import { expect } from 'vitest';

import * as Trajectory from '@dxos/compute/Trajectory';
import { Message } from '@dxos/types';

import { runLanes } from './thread-scheduler.ts';

const prompt = (text: string) => Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text }] });

describe('runLanes', () => {
  it.live('a fork that a message starts again still leaves main to the next prompt', () =>
    Effect.gen(function* () {
      const fork = Trajectory.ThreadId.make('fork');
      const [first, posted, next] = [prompt('fork prompt'), prompt('message to the fork'), prompt('next')];
      const queue = [first];
      const ran: [string, string | undefined][] = [];
      yield* runLanes(
        {
          pending: Effect.sync(() => [...queue]),
          run: (message, thread) =>
            Effect.gen(function* () {
              ran.push([Message.extractText(message), thread]);
              if (message === first) {
                queue.push(posted);
              } else if (message === posted) {
                queue.push(next);
                // Ends only once the next prompt has run beside it.
                while (!ran.some(([text]) => text === 'next')) {
                  yield* Effect.sleep(5);
                }
              }
            }),
          open: () => Effect.succeed(Trajectory.ThreadId.make('light')),
          merge: () => Effect.void,
          forked: (message) => Effect.succeed(message === first ? fork : undefined),
          interrupted: () => Effect.succeed(undefined),
          posted: (message) => (message === posted ? { thread: fork, taken: false } : undefined),
          delegated: () => Effect.succeed(undefined),
          started: () => Effect.succeed(true),
        },
        { wake: yield* Queue.sliding<void>(1) },
      );
      expect(ran).toEqual([
        ['fork prompt', 'fork'],
        ['message to the fork', 'fork'],
        ['next', undefined],
      ]);
    }),
  );
});
