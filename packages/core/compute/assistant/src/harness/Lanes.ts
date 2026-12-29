//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { OpaqueToolkit } from '@dxos/ai';

import { THREAD_DELEGATE, THREAD_WAIT } from '../session/ThreadToolkit.ts';

export const THREAD_LIST = 'thread_list';
export const THREAD_SEND = 'thread_send';
export const THREAD_STOP = 'thread_stop';

/** Every tool a turn manages the threads beside it with, those of the session included. */
export const TOOLS = [THREAD_LIST, THREAD_SEND, THREAD_STOP, THREAD_WAIT, THREAD_DELEGATE] as const;

/** When a thread reads a message sent to it: at its next step, or once its turn has ended. */
export const Delivery = Schema.Literals(['now', 'after']);
export type Delivery = Schema.Schema.Type<typeof Delivery>;

const ThreadParameter = Schema.String.annotate({
  description: 'Id of the thread, as listed or from its <thread id="…"> tag.',
});

const ThreadList = Tool.make(THREAD_LIST, {
  description: 'Returns the threads of this conversation that are running now: id, title, status and latest step.',
  parameters: Tool.EmptyParams,
  success: Schema.String,
});

const ThreadSend = Tool.make(THREAD_SEND, {
  description:
    'Sends a message to another running thread. With `finish`, that thread takes over your request, and you do ' +
    'nothing more: use it when the thread already does what your request asks, or would change the same things.',
  parameters: Schema.Struct({
    thread: ThreadParameter,
    message: Schema.String.annotate({
      description: 'What the thread has to know or do. With `finish`, the words of your request are added for you.',
    }),
    when: Schema.optional(
      Delivery.annotate({
        description:
          'now (default): the thread reads it at its next step. after: once it has finished its current work.',
      }),
    ),
    finish: Schema.optional(
      Schema.Boolean.annotate({ description: 'Hand your request over to that thread and end your own.' }),
    ),
  }),
  success: Schema.String,
});

const ThreadStop = Tool.make(THREAD_STOP, {
  description: 'Stops another running thread, keeping what it did. Call it when its work is no longer wanted.',
  parameters: Schema.Struct({ thread: ThreadParameter }),
  success: Schema.String,
});

/** The tools a turn manages the threads beside it with, those of the session left out. */
export const LaneToolkit = Toolkit.make(ThreadList, ThreadSend, ThreadStop);

export type SendRequest = {
  readonly thread: string;
  readonly message: string;
  readonly when: Delivery;
  readonly finish: boolean;
};

/** What the harness does for the tools of one turn; each answer is the tool's result. */
export interface Control {
  readonly list: Effect.Effect<string>;
  readonly send: (request: SendRequest) => Effect.Effect<string>;
  readonly stop: (thread: string) => Effect.Effect<string>;
}

/** The tools that let one turn manage the threads beside it. */
export const makeToolkit = (control: Control): OpaqueToolkit.OpaqueToolkit =>
  OpaqueToolkit.make(
    LaneToolkit,
    LaneToolkit.toLayer({
      [THREAD_LIST]: () => control.list,
      [THREAD_SEND]: ({ thread, message, when = 'now', finish = false }) =>
        control.send({ thread, message, when, finish }),
      [THREAD_STOP]: ({ thread }) => control.stop(thread),
    }),
  );
