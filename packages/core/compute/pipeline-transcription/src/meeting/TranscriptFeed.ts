//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { generateName } from '@dxos/display-name';
import { Database, EID, Feed, Filter, Query, type Ref } from '@dxos/echo';
import { Space } from '@dxos/halo';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { Message } from '@dxos/types';

import { optionalService } from './optional-service.ts';

/** What a routine binds for a script that reads a transcript: its feed, and the routine's position in it. */
export type Options = {
  readonly feed: Ref.Ref<Feed.Feed>;
  readonly cursor?: Ref.Ref<Cursor.Cursor>;
};

/** What a run did, by the stage that did it. */
export type Tally = {
  /** Lines annotated with the names they hold. */
  annotated: number;
  /** Facts extracted from the lines. */
  extracted: number;
  /** Lines the outline was brought up to date with. */
  summarized: number;
};

/** What {@link commit} returns, which a script declares as its output: EDGE fails a run whose result holds more than that. */
export const Output = Schema.Struct({
  /** Messages the feed held. */
  read: Schema.Number,
  annotated: Schema.Number,
  extracted: Schema.Number,
  summarized: Schema.Number,
});

/** A transcript as one run reads it: everything the feed held when the run started, and what is new in it. */
export type Reading = {
  readonly feed: Feed.Feed;
  readonly cursor?: Cursor.Cursor;
  /** Every message of the feed in order: lines, and the annotations and snapshots earlier runs appended. */
  readonly messages: readonly Message.Message[];
  /** The messages somebody said. */
  readonly lines: readonly Message.Message[];
  /** Whether a message arrived since the last run that finished; every one has when there is no position. */
  readonly isFresh: (message: Message.Message) => boolean;
  /** Whether an earlier run annotated a line. */
  readonly isAnnotated: (message: Message.Message) => boolean;
  /** Who said a line; nothing for one whose speaker is known only by an id the run cannot resolve. */
  readonly nameOf: (message: Message.Message) => string | undefined;
  readonly tally: Tally;
};

/** Whether a message holds something said, rather than what a stage wrote about it. */
export const isLine = (message: Message.Message): boolean => message.blocks.some(({ _tag }) => _tag === 'transcript');

/** What a message says, a block per line. */
export const textOf = (message: Message.Message): string =>
  message.blocks.flatMap((block) => (block._tag === 'transcript' ? [block.text] : [])).join('\n');

/**
 * The names of the space's members by DID, since a line of a live call names its speaker by DID alone; one who chose no
 * name has the generated one the app shows. Empty where the run has no membership to read.
 */
const loadMemberNames = Effect.gen(function* () {
  const spaces = yield* optionalService(Space.Service);
  if (Option.isNone(spaces)) {
    return new Map<string, string>();
  }
  const members = yield* spaces.value.members(yield* Database.spaceId).pipe(Stream.runHead);
  return new Map<string, string>(
    Option.getOrElse(members, () => []).flatMap(({ did, displayName, identityKey }) => {
      const name = displayName ?? (identityKey ? generateName(identityKey) : undefined);
      return did && name ? [[did, name] as const] : [];
    }),
  );
}).pipe(Effect.scoped);

/** Reads the transcript for one run. */
export const open = Effect.fnUntraced(function* (options: Options) {
  const feed = yield* Database.load(options.feed);
  const cursor = options.cursor ? yield* Database.load(options.cursor) : undefined;
  // The whole feed by type, not past the Cursor with `Filter.feedCursor`: a cursor-filtered feed read returns nothing
  // in the browser client.
  const messages = yield* Feed.query(feed, Query.select(Filter.type(Message.Message))).run;
  const seen = cursor?.max === undefined ? -1 : messages.findIndex((message) => Feed.getCursor(message) === cursor.max);
  const fresh = new Set(messages.slice(seen + 1).map(({ id }) => id));
  const annotated = new Set(
    messages.flatMap(({ blocks }) =>
      blocks.flatMap((block) => {
        const eid = block._tag === 'annotation' ? EID.tryParse(block.message.uri) : undefined;
        const id = eid && EID.getEntityId(eid);
        return id ? [id] : [];
      }),
    ),
  );

  const memberNames = yield* loadMemberNames;

  const reading: Reading = {
    feed,
    cursor,
    messages,
    lines: messages.filter(isLine),
    isFresh: ({ id }) => fresh.has(id),
    isAnnotated: ({ id }) => annotated.has(id),
    nameOf: ({ sender }) => sender.name ?? (sender.identityDid ? memberNames.get(sender.identityDid) : undefined),
    tally: { annotated: 0, extracted: 0, summarized: 0 },
  };
  return reading;
});

/** Every line of the transcript, in order; each stage picks those it has not handled. */
export const lines = (reading: Reading): Stream.Stream<Message.Message> => Stream.fromIterable(reading.lines);

/**
 * Ends a run over `reading`: once the pipeline finishes, its routine's position moves past everything the run read, so
 * what the run itself appended comes next. A pipeline that fails leaves the position, with the error, for the next run.
 */
export const commit =
  (reading: Reading) =>
  <E, R>(pipeline: Effect.Effect<unknown, E, R>) =>
    Effect.gen(function* () {
      const { cursor, messages, tally } = reading;
      yield* pipeline.pipe(
        Effect.onError(
          Effect.fnUntraced(function* (cause: Cause.Cause<unknown>) {
            if (cursor && !Cause.hasInterruptsOnly(cause)) {
              Cursor.recordError(cursor, Cause.pretty(cause).slice(0, 500));
              yield* Database.flush();
            }
          }),
        ),
      );
      if (cursor) {
        Cursor.advance(cursor, messages.length > 0 ? Feed.getCursor(messages[messages.length - 1]) : undefined);
        yield* Database.flush();
      }
      log.info('transcript read', { read: messages.length, ...tally });
      return { read: messages.length, ...tally };
    });
