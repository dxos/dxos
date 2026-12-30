//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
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
      const nextRan = yield* Deferred.make<void>();
      yield* runLanes(
        {
          pending: Effect.sync(() => [...queue]),
          run: Effect.fnUntraced(function* (message, thread) {
            ran.push([Message.extractText(message), thread]);
            if (message === first) {
              queue.push(posted);
            } else if (message === posted) {
              queue.push(next);
              // Ends only once the next prompt has run beside it.
              yield* Deferred.await(nextRan);
            } else {
              yield* Deferred.succeed(nextRan, undefined);
            }
          }),
          open: () => Effect.succeed(Trajectory.ThreadId.make('light')),
          merge: () => Effect.void,
          forked: (message) => Effect.succeed(message === first ? fork : undefined),
          interrupted: () => Effect.succeed(undefined),
          posted: (message) => (message === posted ? { thread: fork, taken: false } : undefined),
          delegated: () => Effect.succeed(undefined),
          waiting: Effect.succeed(new Set()),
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

  it.live('two prompts the same interrupted turn had read run one after the other', () =>
    Effect.gen(function* () {
      const thread = Trajectory.ThreadId.make('interrupted');
      const [first, handed] = [prompt('first'), prompt('handed over')];
      let dead = true;
      let active = 0;
      const ran: [string, string | undefined, number][] = [];
      yield* runLanes(
        {
          // Running either one closes the turn that died, and with it what made the other pending.
          pending: Effect.sync(() => (dead ? [first, handed] : [])),
          run: (message, thread) =>
            Effect.gen(function* () {
              dead = false;
              ran.push([Message.extractText(message), thread, active++]);
              yield* Effect.sleep(20);
              active--;
            }),
          open: () => Effect.succeed(Trajectory.ThreadId.make('light')),
          merge: () => Effect.void,
          forked: () => Effect.succeed(undefined),
          interrupted: () => Effect.sync(() => (dead ? { thread } : undefined)),
          posted: () => undefined,
          delegated: () => Effect.succeed(undefined),
          waiting: Effect.succeed(new Set()),
          started: () => Effect.succeed(true),
        },
        { wake: yield* Queue.sliding<void>(1) },
      );
      expect(ran).toEqual([
        ['first', 'interrupted', 0],
        ['handed over', undefined, 0],
      ]);
    }),
  );

  it.live('every prompt an interrupted turn on main had read runs, also those over the limit', () =>
    Effect.gen(function* () {
      const read = ['first', 'second', 'third', 'fourth'].map(prompt);
      let dead = true;
      const ran: string[] = [];
      yield* runLanes(
        {
          // Running one closes the turn that died, and with it what made the others pending.
          pending: Effect.sync(() => (dead ? read : [])),
          run: (message) =>
            Effect.gen(function* () {
              dead = false;
              ran.push(Message.extractText(message));
              yield* Effect.sleep(20);
            }),
          open: (message) => Effect.succeed(Trajectory.ThreadId.make(message.id)),
          merge: () => Effect.void,
          forked: () => Effect.succeed(undefined),
          interrupted: () => Effect.sync(() => (dead ? {} : undefined)),
          posted: () => undefined,
          delegated: () => Effect.succeed(undefined),
          waiting: Effect.succeed(new Set()),
          started: () => Effect.succeed(true),
        },
        { limit: 1, wake: yield* Queue.sliding<void>(1) },
      );
      expect(ran.toSorted()).toEqual(['first', 'fourth', 'second', 'third']);
    }),
  );

  it.live('a prompt that finds no slot does not keep a subagent behind it waiting', () =>
    Effect.gen(function* () {
      const child = Trajectory.ThreadId.make('child');
      const [main, light, late, task] = ['main', 'light', 'late', 'task'].map(prompt);
      const queue = [main, light];
      const childRan = yield* Deferred.make<void>();
      const ran: string[] = [];
      yield* runLanes(
        {
          pending: Effect.sync(() => [...queue]),
          run: Effect.fnUntraced(function* (message) {
            ran.push(Message.extractText(message));
            if (message === light) {
              // Its slot is the only one, and the prompt ahead of the task it waits for finds none.
              queue.push(late, task);
            }
            yield* message === task ? Deferred.succeed(childRan, undefined) : Deferred.await(childRan);
          }),
          open: (message) => Effect.succeed(Trajectory.ThreadId.make(message.id)),
          merge: () => Effect.void,
          forked: () => Effect.succeed(undefined),
          interrupted: () => Effect.succeed(undefined),
          posted: () => undefined,
          delegated: (message) => Effect.succeed(message === task ? child : undefined),
          waiting: Effect.succeed(new Set()),
          started: () => Effect.succeed(true),
        },
        { limit: 1, wake: yield* Queue.sliding<void>(1) },
      );
      expect(ran).toEqual(['main', 'light', 'task', 'late']);
    }),
  );
});
