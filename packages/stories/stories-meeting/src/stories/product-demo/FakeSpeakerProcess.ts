//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Operation from '@dxos/compute/Operation';
import { log } from '@dxos/log';

/** One process per fake speaker of a call. */
export const KEY = 'org.dxos.plugin.meeting.story.fake-speaker';

/** Who enters the call: the room, the speaker's key and name, and the file that is its camera and microphone. */
export const Speaker = Schema.Struct({
  roomId: Schema.String,
  id: Schema.String,
  name: Schema.String,
  /** Absent when the speaker has no track; the {@link Stage} decides whether it can enter without one. */
  src: Schema.optional(Schema.String),
});
export type Speaker = Schema.Schema.Type<typeof Speaker>;

/** When the speaker talks, in seconds on its track's clock, and where the track is cut. */
export const Part = Schema.Struct({
  lines: Schema.Array(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  /** Nothing past it may be heard: a part that is a cut of its track ends before the track does. */
  duration: Schema.Number,
});
export type Part = Schema.Schema.Type<typeof Part>;

/** `join` enters the call, paused; `play` starts the track and follows the part; `stop` leaves and ends the process. */
export const Input = Schema.Union([
  Schema.TaggedStruct('join', { speaker: Speaker }),
  Schema.TaggedStruct('play', { part: Part }),
  Schema.TaggedStruct('stop', {}),
]);
export type Input = Schema.Schema.Type<typeof Input>;

/** Where the speaker is, written as each change happens. */
export const Output = Schema.Struct({
  status: Schema.Literals(['joining', 'live', 'speaking', 'left', 'failed']),
  /** Why the speaker failed, or what whoever watches it should know. */
  detail: Schema.optional(Schema.String),
});
export type Output = Schema.Schema.Type<typeof Output>;

/** A speaker's place in a call. */
export type Seat = {
  /** What whoever watches the speaker should know about how it entered. */
  detail?: string;
  /** Plays the speaker's track from the top. */
  play(): Promise<void>;
  /** Stops the track where it is; the speaker stays in the call. */
  pause(): void;
  leave(): Promise<void>;
};

/**
 * The call a fake speaker enters: the one boundary between this process and the kind of call, so the same process
 * plays a speaker of a simulated call and a participant of a real one.
 */
export type Stage = {
  /** Puts the speaker in the call, paused on its first frame; rejects when it cannot enter. */
  enter(speaker: Speaker): Promise<Seat>;
};

/** How far ahead of its time an alarm may apply a change, so a timer that fires a little early does not re-arm. */
const SLACK_MS = 5;

type Change = { at: number; apply: Effect.Effect<void> };

const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

/**
 * A fake speaker of a call: enters through the {@link Stage}, plays its track on cue, reports when it is saying a
 * line, pauses at the cut and leaves on `stop`. It runs in the page, since its track is a `<video>` there, and holds
 * nothing a restart could resume.
 */
export const make = (stage: Stage) =>
  Operation.makeDurable({
    key: KEY,
    name: 'Fake speaker',
    input: Input,
    output: Output,
    services: [Scope.Scope],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        let seat: Seat | undefined;
        let stopped = false;
        let playedAt = 0;
        let changes: Change[] = [];

        const report = (status: Output['status'], detail = seat?.detail) =>
          Effect.sync(() => ctx.submitOutput(detail === undefined ? { status } : { status, detail }));

        const fail = (reason: Error) =>
          Effect.gen(function* () {
            log.warn('fake speaker failed', { pid: ctx.id, reason: reason.message });
            yield* report('failed', reason.message);
            ctx.fail(reason);
          });

        const leave = Effect.suspend(() => {
          const current = seat;
          seat = undefined;
          changes = [];
          return current
            ? Effect.tryPromise(() => current.leave()).pipe(
                Effect.catch((error) => Effect.sync(() => log.warn('fake speaker did not leave cleanly', { error }))),
              )
            : Effect.void;
        });

        /** Set once the process's scope closes, after which nothing is left to leave a seat. */
        let closed = false;

        // A process terminated without a `stop` must not stay in the call.
        yield* Effect.addFinalizer(() =>
          Effect.suspend(() => {
            closed = true;
            return leave;
          }),
        );

        /** Wakes the process for the next change of the part. */
        const arm = Effect.suspend(() =>
          changes.length > 0 ? ctx.setAlarm(Math.max(0, playedAt + changes[0].at * 1_000 - Date.now())) : Effect.void,
        );

        return {
          onInput: (input: Input) =>
            Effect.gen(function* () {
              switch (input._tag) {
                case 'join': {
                  if (seat || stopped) {
                    return;
                  }
                  yield* report('joining');
                  const refused = yield* Effect.tryPromise(() =>
                    // Interrupting this wait does not stop the entry, so the seat is kept or left where it arrives.
                    stage.enter(input.speaker).then(async (entered) => {
                      if (closed) {
                        await entered.leave();
                      } else {
                        seat = entered;
                      }
                    }),
                  ).pipe(Effect.match({ onFailure: ({ cause }) => toError(cause), onSuccess: () => undefined }));
                  if (refused) {
                    yield* fail(refused);
                    return;
                  }
                  // A `stop` that arrived while the speaker was entering: it leaves at once.
                  if (stopped) {
                    yield* leave;
                    return;
                  }
                  yield* report('live');
                  return;
                }
                case 'play': {
                  const current = seat;
                  if (!current) {
                    return;
                  }
                  const { lines, duration } = input.part;
                  const refused = yield* Effect.tryPromise(() => current.play()).pipe(
                    Effect.match({ onFailure: ({ cause }) => toError(cause), onSuccess: () => undefined }),
                  );
                  if (refused) {
                    yield* leave;
                    yield* fail(new Error(`The track did not play: ${refused.message}`));
                    return;
                  }
                  playedAt = Date.now();
                  changes = [
                    ...lines.flatMap(({ start, end }) => [
                      { at: start, apply: report('speaking') },
                      { at: end, apply: report('live') },
                    ]),
                    {
                      at: duration,
                      apply: Effect.sync(() => seat?.pause()).pipe(Effect.andThen(report('live'))),
                    },
                  ]
                    .filter(({ at }) => at <= duration)
                    .sort((left, right) => left.at - right.at);
                  yield* arm;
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
              const elapsed = Date.now() - playedAt + SLACK_MS;
              while (changes.length > 0 && changes[0].at * 1_000 <= elapsed) {
                const [change] = changes.splice(0, 1);
                yield* change.apply;
              }
              yield* arm;
            }),
        };
      }),
    ),
  );
