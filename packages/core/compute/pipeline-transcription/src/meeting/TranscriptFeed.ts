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
import { Database, Feed, Filter, Obj, Query, type Ref } from '@dxos/echo';
import { Space } from '@dxos/halo';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { Transcript } from '@dxos/types';

import { optionalService } from './optional-service.ts';

/** The types a script that reads a transcript declares: a deployed function's database knows only those. */
export const types = [Transcript.Transcript, Transcript.TranscriptEntry];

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
  /** Entries the feed held. */
  read: Schema.Number,
  annotated: Schema.Number,
  extracted: Schema.Number,
  summarized: Schema.Number,
});

/** A transcript as one run reads it: everything the feed held when the run started, and what is new in it. */
export type Reading = {
  readonly feed: Feed.Feed;
  readonly cursor?: Cursor.Cursor;
  /** Every entry of the feed in order: what was said, and what earlier runs wrote about it. */
  readonly entries: readonly Transcript.TranscriptEntry[];
  /** What was said, as the transcript shows it. */
  readonly lines: readonly Transcript.Line[];
  /** Whether a line arrived since the last run that finished; every one has when there is no position. */
  readonly isFresh: (line: Transcript.Line) => boolean;
  /** Who said a line; nothing for one whose speaker is known only by an id the run cannot resolve. */
  readonly nameOf: (line: Transcript.Line) => string | undefined;
  /** The URI of the entry that holds a line. */
  readonly uriOf: (line: Transcript.Line) => string | undefined;
  /** When a line was said, in epoch milliseconds; nothing where the feed's Transcript cannot be found. */
  readonly spokenAt: (line: Transcript.Line) => number | undefined;
  readonly tally: Tally;
};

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
  const entries = yield* Feed.query(feed, Query.select(Filter.type(Transcript.TranscriptEntry))).run;
  const seen = cursor?.max === undefined ? -1 : entries.findIndex((entry) => Feed.getCursor(entry) === cursor.max);
  const fresh = new Set(
    entries.slice(seen + 1).flatMap(({ content }) => (content._tag === 'utterance' ? [content.id] : [])),
  );
  const uris = new Map(
    entries.flatMap((entry) =>
      entry.content._tag === 'utterance' ? [[entry.content.id, Obj.getURI(entry)] as const] : [],
    ),
  );
  // A routine binds the feed alone, and the feed's times count from its Transcript's start.
  const [transcript] = yield* Database.query(
    Query.select(Filter.id(feed.id)).referencedBy(Transcript.Transcript, 'feed'),
  ).run;

  const memberNames = yield* loadMemberNames;

  const reading: Reading = {
    feed,
    cursor,
    entries,
    lines: Transcript.toLines(entries.map(({ content }) => content)).filter((line) => line._tag === 'utterance'),
    isFresh: ({ id }) => fresh.has(id),
    nameOf: ({ speaker }) => {
      if (speaker && !speaker.actor) {
        return memberNames.get(speaker.id) ?? `Speaker ${speaker.id}`;
      }
      const did = speaker?.actor?.identityDid;
      return speaker?.actor?.name ?? (did ? memberNames.get(did) : undefined);
    },
    uriOf: ({ id }) => uris.get(id),
    spokenAt: ({ start }) => (transcript ? Transcript.startedAt(transcript) + start : undefined),
    tally: { annotated: 0, extracted: 0, summarized: 0 },
  };
  return reading;
});

/** Every line of the transcript, in order; each stage picks those it has not handled. */
export const lines = (reading: Reading): Stream.Stream<Transcript.Line> => Stream.fromIterable(reading.lines);

/**
 * Ends a run over `reading`: once the pipeline finishes, its routine's position moves past everything the run read, so
 * what the run itself appended comes next. A pipeline that fails leaves the position, with the error, for the next run.
 */
export const commit =
  (reading: Reading) =>
  <E, R>(pipeline: Effect.Effect<unknown, E, R>) =>
    Effect.gen(function* () {
      const { cursor, entries, tally } = reading;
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
        Cursor.advance(cursor, entries.length > 0 ? Feed.getCursor(entries[entries.length - 1]) : undefined);
        yield* Database.flush();
      }
      log.info('transcript read', { read: entries.length, ...tally });
      return { read: entries.length, ...tally };
    });
