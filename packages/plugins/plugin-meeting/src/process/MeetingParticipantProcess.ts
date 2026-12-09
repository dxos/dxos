//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as StorageService from '@dxos/compute/StorageService';
import { Annotation, Database, Feed, Filter, Obj } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { Message, Transcript } from '@dxos/types';

import { Meeting } from '#types';

/** One process per room: the app spawns it against the room's `Meeting`, which is also the spawn's target. */
export const KEY = 'org.dxos.plugin.meeting.process.participant';

/** `listen` starts listening to the RealtimeKit meeting; `stop` closes the stream and ends the process. */
export const Input = Schema.Union([
  Schema.TaggedStruct('listen', { meetingId: Schema.String }),
  Schema.TaggedStruct('stop', {}),
]);
export type Input = Schema.Schema.Type<typeof Input>;

/** An event accepted from the stream, with the id of the message it becomes, kept until it is in the feed. */
const Accepted = Schema.Struct({ id: EntityId, key: Schema.String, event: CallsService.TranscriptEvent });
type Accepted = Schema.Schema.Type<typeof Accepted>;

/**
 * While listening, the process keeps an alarm this far ahead: a host that evicts it (a Durable Object on EDGE) restarts
 * it from the alarm, and the restart appends what was stored and listens again.
 */
export const WAKE_INTERVAL_MS = 30_000;

/** Recent dedupe keys kept in durable state; RealtimeKit replays at most a resume's queue, never older lines. */
const SEEN_LIMIT = 500;

const MeetingIdCell = StorageService.cell(Schema.fromJsonString(Schema.String), 'meetingId');
const PendingCell = StorageService.cell(Schema.fromJsonString(Schema.Array(Accepted)), 'pending').pipe(
  StorageService.withDefault((): readonly Accepted[] => []),
);
const SeenCell = StorageService.cell(Schema.fromJsonString(Schema.Array(Schema.String)), 'seen').pipe(
  StorageService.withDefault((): readonly string[] => []),
);

/**
 * A segment is the same segment when its speaker, start and text match: `started` alone is to the second, so two short
 * lines of one speaker can share it.
 */
export const dedupeKey = (event: CallsService.TranscriptEvent): string =>
  CallsService.isTranscriptGap(event)
    ? ['gap', event.from, event.to].join('\u0000')
    : [event.speaker, event.started, event.text].join('\u0000');

/** The feed message for an event: a transcript line from its speaker, or a status marker for a gap. */
export const toMessage = (id: EntityId, event: CallsService.TranscriptEvent): Message.Message =>
  CallsService.isTranscriptGap(event)
    ? Obj.make(Message.Message, {
        id,
        created: event.to,
        sender: { name: 'Transcription' },
        blocks: [
          {
            _tag: 'status',
            statusText: `Transcription was interrupted from ${event.from} to ${event.to}; speech in between may be missing.`,
          },
        ],
      })
    : Obj.make(Message.Message, {
        id,
        created: event.started,
        sender: { identityDid: event.speaker },
        blocks: [{ _tag: 'transcript', started: event.started, text: event.text }],
      });

/**
 * The Meeting Participant Process: listens to a meeting through `CallsService.transcript` and appends each segment,
 * and each gap as a marker, to the `Meeting`'s transcript feed once, in arrival order. It runs unchanged locally and
 * on EDGE; the host supplies the `CallsService` implementation.
 *
 * Each accepted event is stored in the process's durable state with its message id before it is appended, so an
 * eviction between the two neither loses it nor appends it twice: a restart appends what is stored unless the feed
 * already holds that id.
 */
export const make = () =>
  Operation.makeDurable({
    key: KEY,
    name: 'Meeting participant',
    input: Input,
    output: Schema.Void,
    types: [Meeting.Meeting, Transcript.Transcript, Feed.Feed, Message.Message],
    services: [Database.Service, CallsService.Contract],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        const target = Annotation.getDictionary(ctx.params.annotations, Process.TargetAnnotation).pipe(
          Option.getOrUndefined,
        );
        if (target == null) {
          return yield* Effect.die(new Error('The meeting participant process requires its target set to a Meeting.'));
        }
        const meeting = yield* Database.resolve(target, Meeting.Meeting).pipe(Effect.orDie);
        const transcript = yield* Database.load(meeting.transcript).pipe(Effect.orDie);
        const feed = yield* Database.load(transcript.feed).pipe(Effect.orDie);
        const calls = yield* CallsService.Contract;
        const processScope = yield* Effect.scope;

        /** Appends a stored event unless the feed already holds its message, then forgets it. */
        const appendOne = (accepted: Accepted) =>
          Effect.gen(function* () {
            const existing = yield* Feed.query(feed, Filter.id(accepted.id)).run;
            if (existing.length === 0) {
              yield* Feed.append(feed, [toMessage(accepted.id, accepted.event)]);
            }
            const pending = yield* PendingCell.get;
            yield* PendingCell.set(pending.filter((entry) => entry.id !== accepted.id));
          });

        const appendPending = Effect.gen(function* () {
          for (const accepted of yield* PendingCell.get) {
            yield* appendOne(accepted);
          }
        });

        /** Accepts an event once: stores it, then appends it. */
        const accept = (event: CallsService.TranscriptEvent) =>
          Effect.gen(function* () {
            const key = dedupeKey(event);
            const seen = yield* SeenCell.get;
            if (seen.includes(key)) {
              return;
            }
            const accepted: Accepted = { id: EntityId.random(), key, event };
            yield* PendingCell.set([...(yield* PendingCell.get), accepted]);
            yield* SeenCell.set([...seen, key].slice(-SEEN_LIMIT));
            yield* appendOne(accepted);
          });

        /** How the stream ended; the process ends from `onAlarm`, since only a handler's return applies `succeed`. */
        let ended: { error?: Error } | undefined;
        const listen = (meetingId: string) =>
          calls.transcript({ meetingId }).pipe(
            Stream.runForEach(accept),
            Effect.matchCauseEffect({
              onSuccess: () => Effect.sync(() => (ended = {})),
              onFailure: (cause) =>
                Effect.sync(() => {
                  log.warn('meeting transcript failed', { meetingId, cause });
                  ended = { error: new Error(`The meeting's transcript failed: ${String(cause)}`) };
                }),
            }),
            Effect.andThen(ctx.setAlarm(0)),
          );

        let listener: Fiber.Fiber<void> | undefined;
        const start = (meetingId: string) =>
          Effect.gen(function* () {
            if (listener) {
              return;
            }
            yield* MeetingIdCell.set(meetingId);
            // Forked into the process's scope: a handler returns at once, and the listener lives as long as the process.
            listener = yield* listen(meetingId).pipe(Effect.forkIn(processScope));
            yield* ctx.setAlarm(WAKE_INTERVAL_MS);
          });

        // Restarted after an eviction: what was accepted but not yet appended goes first, then the listener resumes.
        yield* appendPending.pipe(Effect.orDie);
        const resumed = yield* MeetingIdCell.get.pipe(Effect.orDie);
        if (Option.isSome(resumed)) {
          yield* start(resumed.value).pipe(Effect.orDie);
        }

        return {
          onAlarm: () =>
            Effect.suspend(() => {
              if (ended?.error) {
                ctx.fail(ended.error);
              } else if (ended) {
                ctx.succeed();
              } else if (listener) {
                return ctx.setAlarm(WAKE_INTERVAL_MS);
              }
              return Effect.void;
            }),
          onInput: (input: Input) =>
            Effect.gen(function* () {
              switch (input._tag) {
                case 'listen':
                  yield* start(input.meetingId);
                  return;
                case 'stop': {
                  // Interrupting the listener closes the stream, and with it the agent's socket.
                  if (listener) {
                    yield* Fiber.interrupt(listener);
                  }
                  yield* appendPending;
                  ctx.succeed();
                  return;
                }
              }
            }).pipe(Effect.orDie),
        };
      }),
    ),
  );
