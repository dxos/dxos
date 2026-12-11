//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Annotation, Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';

/**
 * Each pipeline's position in a feed, by the pipeline's name: where positions were kept before a pipeline kept its own
 * Cursor. {@link feed} moves a name's entry into the pipeline's Cursor the first time it runs with one.
 */
export const CursorsAnnotation = Annotation.make({
  id: 'org.dxos.annotation.pipeline-cursors',
  schema: Schema.Record(Schema.String, Feed.Cursor),
  keyed: true,
});

/**
 * The input a pipeline script declares to receive its position: the `org.dxos.type.cursor` Cursor its routine owns, and
 * the event of the trigger that ran it.
 * Typed as any object, since `@dxos/link`, which defines the Cursor, depends on this package.
 */
export const Input = Schema.Struct({
  cursor: Ref.Ref(Obj.Unknown).pipe(
    Schema.annotate({
      description: "The pipeline's position in its source; the routine that runs the script binds it.",
    }),
    Schema.optional,
  ),
  event: Schema.Any.pipe(
    Schema.annotate({
      description: 'The trigger event that started the run, such as the feed item for a feed trigger.',
    }),
    Schema.optional,
  ),
});
export type Input = Schema.Schema.Type<typeof Input>;

/** Items read from the feed per query. */
export const DEFAULT_PAGE_SIZE = 100;

export type FeedOptions<F extends Filter.Any> = {
  /** Names this pipeline in errors, and the entry of {@link CursorsAnnotation} its position moves from. */
  readonly name: string;
  /**
   * The Cursor that holds this pipeline's position: its `max` is where the run starts, and a run writes `max`,
   * `lastTick` and `lastError`. Without one the run reads from the start and keeps no position.
   */
  readonly cursor?: Ref.Ref<Obj.Unknown>;
  /** The items the pipeline reads; the others are passed over. */
  readonly filter?: F;
  readonly pageSize?: number;
};

/** What a {@link feed} run read. */
export type FeedResult = {
  readonly read: number;
  /** The position the pipeline now holds. */
  readonly cursor: Feed.Cursor;
};

/** The fields of a Cursor a pipeline reads and writes. */
type CursorFields = { max?: string; lastTick?: string; lastError?: string };

/** A string field of a Cursor, read by name since the Cursor's type is not known here. */
const readField = (cursor: Obj.Unknown, field: keyof CursorFields): string | undefined => {
  const value = Obj.getValue(cursor, [field]);
  return typeof value === 'string' ? value : undefined;
};

/**
 * Writes a Cursor's fields by name rather than through its schema, which a deployed script's database may not have
 * registered.
 */
const writeFields = (cursor: Obj.Unknown, fields: CursorFields): void => {
  Obj.update(cursor, (cursor) => {
    Object.assign(cursor, fields);
  });
};

/** The position a Cursor holds in its feed: its `max`, or {@link Feed.START} when it has read nothing. */
export const cursor = (cursor: Obj.Unknown): Feed.Cursor => {
  const max = readField(cursor, 'max');
  return max === undefined ? Feed.START : Feed.Cursor.make(max);
};

/**
 * Moves a Cursor back to the start of its feed, so the pipeline's next run reads every item again. Sets `max` rather
 * than clearing it, so a position left in {@link CursorsAnnotation} is never moved over the reset.
 */
export const reset = (cursor: Obj.Unknown): Effect.Effect<void, never, Database.Service> =>
  Effect.andThen(
    Effect.sync(() => writeFields(cursor, { max: Feed.START })),
    Database.flush(),
  );

const legacyCursor = (feed: Feed.Feed, name: string): Option.Option<Feed.Cursor> =>
  Annotation.get(feed, CursorsAnnotation).pipe(Option.flatMap((cursors) => Option.fromNullishOr(cursors[name])));

/** How far a run moved the Cursor its input binds as `cursor`, for a host that records runs. */
export type Range = {
  /** The Cursor's id. */
  readonly cursor: string;
  /** Where the Cursor stood as the run began: {@link Feed.START} for a first run and the first after a reset. */
  readonly from: Feed.Cursor;
  /** Where it stood as the run ended. */
  readonly to: Feed.Cursor;
};

/**
 * Told how far each script run moved its Cursor ({@link withRange}). A host that records runs (a script runtime
 * writing to its trace) provides one, as it does `Stage.Reporter`; absent by default.
 */
export const Reporter: Context.Reference<((range: Range) => Effect.Effect<void>) | undefined> = Context.Reference<
  ((range: Range) => Effect.Effect<void>) | undefined
>('@dxos/pipeline/Source/Reporter', { defaultValue: () => undefined });

const cursorRef = (input: unknown): Ref.Ref<Obj.Unknown> | undefined =>
  typeof input === 'object' && input !== null && 'cursor' in input && Ref.isRef(input.cursor)
    ? input.cursor
    : undefined;

/**
 * Runs a script's handler and tells the host's {@link Reporter} how far it moved the Cursor its `input` binds as
 * `cursor`, however the script reads and advances it. Reports as the run ends, failed or not, so a run that failed
 * before it saved its position reads as one that left it where it was. Runs `handler` as is for an input with no
 * Cursor, or where no Reporter is provided.
 */
export const withRange = <A, E, R>(
  input: unknown,
  handler: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R | Database.Service> =>
  Effect.gen(function* () {
    const report = yield* Reporter;
    const ref = cursorRef(input);
    const target =
      report === undefined || ref === undefined ? Option.none() : yield* Database.load(ref).pipe(Effect.option);
    if (report === undefined || Option.isNone(target)) {
      return yield* handler;
    }
    const from = cursor(target.value);
    return yield* handler.pipe(
      Effect.ensuring(Effect.suspend(() => report({ cursor: target.value.id, from, to: cursor(target.value) }))),
    );
  });

/** Moves the name's position out of {@link CursorsAnnotation} into a Cursor that has never held one, once. */
const adoptLegacyCursor = (feed: Feed.Feed, name: string, target: Obj.Unknown): void => {
  if (readField(target, 'max') !== undefined) {
    return;
  }
  const legacy = legacyCursor(feed, name);
  if (Option.isNone(legacy)) {
    return;
  }
  writeFields(target, { max: legacy.value });
  Annotation.update(feed, CursorsAnnotation, (cursors) => {
    delete cursors[name];
  });
};

const errorMessage = (cause: Cause.Cause<unknown>): string => {
  const error = Cause.squash(cause);
  return error instanceof Error ? error.message : String(error);
};

/**
 * Runs `pipeline` over the items of `feed` past the position its Cursor holds, then moves the position past the last
 * item read and stamps `lastTick`. A run that fails records `lastError` and leaves the position where it was, so the
 * next run reads the same items again; a run that finds nothing new runs the pipeline over an empty stream, so its
 * stages still report.
 *
 * A run with no Cursor (a dry run, or a script run outside a routine) reads from the start and keeps no position, unless
 * its name still has a position in {@link CursorsAnnotation}: a script written before it took a Cursor keeps advancing
 * that one, so it does not reread its feed on every run.
 *
 * `source` is the feed, or a query for it (e.g. `Query.type(Mailbox).reference('feed')`), resolved to its first match.
 *
 * Ignores the batch a feed trigger hands its script: a run by hand and a reset trigger read the same way.
 *
 * @deprecated Use the Cursor.advance sink pattern (see the Pipeline skill).
 */
export const feed = <F extends Filter.Any, E, R>(
  source: Feed.Feed | Query.Query<Feed.Feed>,
  { name, cursor: cursorRef, filter, pageSize = DEFAULT_PAGE_SIZE }: FeedOptions<F>,
  pipeline: (items: Stream.Stream<Filter.Type<F>>) => Effect.Effect<void, E, R>,
): Effect.Effect<FeedResult, E, R | Database.Service> =>
  Effect.gen(function* () {
    const feed = Query.is(source)
      ? yield* Database.query(source).first.pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.die(new Error(`No feed matches the query for pipeline '${name}'.`)),
              onSome: Effect.succeed,
            }),
          ),
        )
      : source;
    const target = cursorRef ? yield* Database.load(cursorRef).pipe(Effect.orDie) : undefined;
    if (target) {
      adoptLegacyCursor(feed, name, target);
    }
    const legacy = target === undefined && Option.isSome(legacyCursor(feed, name));
    const current = (): Feed.Cursor =>
      target ? cursor(target) : legacy ? Option.getOrElse(legacyCursor(feed, name), () => Feed.START) : Feed.START;
    const start = current();
    const items: Filter.Type<F>[] = [];
    let last = start;
    for (;;) {
      const range = Filter.feedCursor(last === Feed.START ? {} : { begin: last });
      const page = yield* Feed.query(feed, Query.select(filter ? Filter.and(range, filter) : range).limit(pageSize))
        .run;
      // Ordered by position, since the advance below takes the last item as the furthest read.
      const ready = page
        .flatMap((item) => {
          const position = Feed.getCursor(item);
          return position !== undefined && (last === Feed.START || Feed.compareCursors(position, last) > 0)
            ? [{ item, position }]
            : [];
        })
        .toSorted((left, right) => Feed.compareCursors(left.position, right.position));
      if (ready.length === 0) {
        break;
      }
      items.push(...ready.map(({ item }) => item));
      last = ready[ready.length - 1].position;
      if (page.length < pageSize) {
        break;
      }
    }

    yield* pipeline(Stream.fromIterable(items)).pipe(
      Effect.onError((cause) =>
        target
          ? Effect.andThen(
              Effect.sync(() => writeFields(target, { lastError: errorMessage(cause) })),
              Database.flush(),
            )
          : Effect.void,
      ),
    );

    // A reset that landed while the run read is kept: advancing past it would skip the replay.
    const advance = last !== start && current() === start;
    if (target) {
      writeFields(target, {
        ...(advance ? { max: last } : {}),
        lastTick: new Date().toISOString(),
        lastError: undefined,
      });
      yield* Database.flush();
    } else if (legacy && advance) {
      Annotation.update(feed, CursorsAnnotation, (cursors) => {
        cursors[name] = last;
      });
      yield* Database.flush();
    }
    return { read: items.length, cursor: current() };
  });
