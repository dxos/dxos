//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Operation from '@dxos/compute/Operation';
import { log } from '@dxos/log';

import { type Heard, type Turn, composePrompt, makeForwarder } from './forwarding.ts';

/** One process per talking head of a call. */
export const KEY = 'org.dxos.plugin.meeting.story.avatar';

/** Who enters the call: the room, and the avatar's key and name. */
export const Speaker = Schema.Struct({
  roomId: Schema.String,
  id: Schema.String,
  name: Schema.String,
});
export type Speaker = Schema.Schema.Type<typeof Speaker>;

/** A line of the meeting's transcript; see {@link Heard}. */
export const Line = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  name: Schema.optional(Schema.String),
  agent: Schema.optional(Schema.Boolean),
});

/**
 * `join` enters the call, with what the avatar's model should know; `heard` is a line that reached the meeting's
 * transcript, which the avatar answers unless it is its own; `stop` leaves and ends the process.
 */
export const Input = Schema.Union([
  Schema.TaggedStruct('join', { speaker: Speaker, knowledge: Schema.String }),
  Schema.TaggedStruct('heard', { line: Line }),
  Schema.TaggedStruct('stop', {}),
]);
export type Input = Schema.Schema.Type<typeof Input>;

/** A turn of the conversation as the process attributes it, with how long the avatar took to start its own. */
export const SpokenTurn = Schema.Struct({
  who: Schema.Literals(['you', 'avatar']),
  text: Schema.String,
  /** For the avatar's turn: from the line it answers reaching the transcript to the avatar starting to speak. */
  latencyMs: Schema.optional(Schema.Number),
});
export type SpokenTurn = Schema.Schema.Type<typeof SpokenTurn>;

/** Where the avatar is, written as each change happens, and each turn as it is attributed. */
export const Output = Schema.Struct({
  status: Schema.Literals(['joining', 'live', 'speaking', 'left', 'failed']),
  /** Why the avatar failed, or what whoever watches it should know. */
  detail: Schema.optional(Schema.String),
  turn: Schema.optional(SpokenTurn),
});
export type Output = Schema.Schema.Type<typeof Output>;

/**
 * What the avatar's seat reports since it was last asked: it started or stopped speaking; the words its model gave it
 * to say, as they are generated and once per utterance in full; something whoever watches should know; its end.
 */
export type SeatEvent =
  | { _tag: 'speaking' }
  | { _tag: 'silent' }
  | { _tag: 'said'; text: string; whole: boolean }
  | { _tag: 'note'; detail: string }
  | { _tag: 'ended'; reason: string };

/** The avatar's place in a call. */
export type Seat = {
  /** What whoever watches the avatar should know about how it entered. */
  detail?: string;
  /** Has the avatar's own model answer `prompt`, and the avatar speak the answer in the call. */
  ask(prompt: string): Promise<void>;
  /** The events since the last call, oldest first. */
  drain(): SeatEvent[];
  leave(): Promise<void>;
};

/**
 * The call an avatar enters and the service that animates it: the one boundary between this process and both, so the
 * process holds only the conversation.
 */
export type Stage = {
  /** Starts the avatar and puts it in the call; rejects when either cannot be done. */
  enter(speaker: Speaker): Promise<Seat>;
};

/** How often the process reads what its seat reports. */
const POLL_MS = 200;

/**
 * How long the process waits for another line before it asks: transcription cuts one question into lines, and a line
 * asked on its own gets an answer the next line interrupts.
 */
export const SETTLE_MS = 900;

const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

/**
 * A talking head in a call: a realtime avatar of an external service, whose own model answers what is said to it. It
 * enters through the {@link Stage}, is told each line that reaches the meeting's transcript, asks the avatar to answer
 * those that are not the avatar's own, and reports when the avatar speaks and what each side said. It runs in the
 * page, where the avatar's stream is, and holds nothing a restart could resume.
 */
export const make = (stage: Stage) =>
  Operation.makeDurable({
    key: KEY,
    name: 'Avatar',
    input: Input,
    output: Output,
    services: [Scope.Scope],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        let seat: Seat | undefined;
        let stopped = false;
        let status: Output['status'] = 'joining';
        let detail: string | undefined;
        let knowledge = '';
        let forwarder = makeForwarder({ name: '' });
        const history: Turn[] = [];
        /** When the line being answered reached the transcript, until the avatar starts to answer it. */
        let askedAt: number | undefined;
        let latencyMs: number | undefined;
        /** Whether the utterance being generated has been given to the forwarder in part. */
        let partial = false;
        /** The user's lines not yet put to the avatar, and when the last of them reached the transcript. */
        let pending: string[] = [];
        let pendingAt = 0;

        const report = (next: Output['status'], turn?: SpokenTurn) =>
          Effect.sync(() => {
            status = next;
            ctx.submitOutput({ status, ...(detail === undefined ? {} : { detail }), ...(turn ? { turn } : {}) });
          });

        const fail = (reason: Error) =>
          Effect.gen(function* () {
            log.warn('avatar failed', { pid: ctx.id, reason: reason.message });
            detail = reason.message;
            yield* report('failed');
            ctx.fail(reason);
          });

        const leave = Effect.suspend(() => {
          const current = seat;
          seat = undefined;
          return current
            ? Effect.tryPromise(() => current.leave()).pipe(
                Effect.catch((error) => Effect.sync(() => log.warn('avatar did not leave cleanly', { error }))),
              )
            : Effect.void;
        });

        // A process terminated without a `stop` must not stay in the call, nor keep its session running.
        yield* Effect.addFinalizer(() => leave);

        const apply = (event: SeatEvent) =>
          Effect.gen(function* () {
            switch (event._tag) {
              case 'speaking': {
                if (askedAt !== undefined) {
                  latencyMs = Date.now() - askedAt;
                  askedAt = undefined;
                }
                yield* report('speaking');
                return;
              }
              case 'silent': {
                yield* report('live');
                return;
              }
              case 'said': {
                if (!event.whole) {
                  forwarder.spoke(event.text, Date.now(), partial);
                  partial = true;
                  return;
                }
                if (!partial) {
                  forwarder.spoke(event.text, Date.now());
                }
                partial = false;
                history.push({ who: 'avatar', text: event.text });
                yield* report(status, { who: 'avatar', text: event.text, ...(latencyMs ? { latencyMs } : {}) });
                latencyMs = undefined;
                return;
              }
              case 'note': {
                detail = event.detail;
                yield* report(status);
                return;
              }
              case 'ended': {
                detail = event.reason;
                yield* leave;
                yield* report('left');
                ctx.succeed();
                return;
              }
            }
          });

        /** Puts the user's pending lines to the avatar as one question, once no further line has followed them. */
        const ask = Effect.suspend(() => {
          const current = seat;
          if (!current || pending.length === 0 || Date.now() - pendingAt < SETTLE_MS) {
            return Effect.void;
          }
          const text = pending.join(' ');
          pending = [];
          const prompt = composePrompt({ knowledge, history, text });
          history.push({ who: 'you', text });
          askedAt = pendingAt;
          return Effect.tryPromise(() => current.ask(prompt)).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                // One question lost: the avatar stays in the call for the next.
                log.warn('avatar was not asked', { error });
                askedAt = undefined;
              }),
            ),
          );
        });

        return {
          onInput: (input: Input) =>
            Effect.gen(function* () {
              switch (input._tag) {
                case 'join': {
                  if (seat || stopped) {
                    return;
                  }
                  knowledge = input.knowledge;
                  forwarder = makeForwarder({ name: input.speaker.name });
                  yield* report('joining');
                  const entered = yield* Effect.tryPromise(() => stage.enter(input.speaker)).pipe(
                    Effect.match({ onFailure: ({ cause }) => toError(cause), onSuccess: (entered) => entered }),
                  );
                  if (entered instanceof Error) {
                    yield* fail(entered);
                    return;
                  }
                  seat = entered;
                  // A `stop` that arrived while the avatar was entering: it leaves at once.
                  if (stopped) {
                    yield* leave;
                    return;
                  }
                  detail = entered.detail;
                  yield* report('live');
                  yield* ctx.setAlarm(POLL_MS);
                  return;
                }
                case 'heard': {
                  const current = seat;
                  if (!current) {
                    return;
                  }
                  // What the avatar said since the last alarm is recorded first, so its own line is not taken for a question.
                  for (const event of current.drain()) {
                    yield* apply(event);
                  }
                  if (!seat) {
                    return;
                  }
                  const verdict = forwarder.judge(input.line, Date.now());
                  log('avatar heard a line', { id: input.line.id, verdict });
                  if (verdict !== 'forward') {
                    return;
                  }
                  pending.push(input.line.text);
                  pendingAt = Date.now();
                  yield* report(status, { who: 'you', text: input.line.text });
                  return;
                }
                case 'stop': {
                  stopped = true;
                  yield* leave;
                  yield* report('left');
                  ctx.succeed();
                  return;
                }
              }
            }),
          onAlarm: () =>
            Effect.gen(function* () {
              for (const event of seat?.drain() ?? []) {
                yield* apply(event);
              }
              yield* ask;
              if (seat) {
                yield* ctx.setAlarm(POLL_MS);
              }
            }),
        };
      }),
    ),
  );
