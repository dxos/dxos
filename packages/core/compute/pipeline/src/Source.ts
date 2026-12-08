//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Annotation, Database, Feed, Filter, Query } from '@dxos/echo';

/**
 * Each pipeline's position in a feed, by the pipeline's name. Kept on the feed rather than on a trigger, so a run by
 * hand and a fired run read from the same place and two pipelines over one feed keep two positions.
 */
export const CursorsAnnotation = Annotation.make({
  id: 'org.dxos.annotation.pipeline-cursors',
  schema: Schema.Record(Schema.String, Feed.Cursor),
  keyed: true,
});

/** Items read from the feed per query. */
export const DEFAULT_PAGE_SIZE = 100;

export type FeedOptions<F extends Filter.Any> = {
  /** Names this pipeline's position in the feed. */
  readonly name: string;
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

/** The position the named pipeline holds in the feed; {@link Feed.START} when it has read nothing. */
export const cursor = (feed: Feed.Feed, name: string): Feed.Cursor =>
  Annotation.get(feed, CursorsAnnotation).pipe(
    Option.flatMap((cursors) => Option.fromNullishOr(cursors[name])),
    Option.getOrElse(() => Feed.START),
  );

/**
 * Moves the named pipeline back to the start of the feed, so its next run reads every item again; with no name, every
 * pipeline that holds a position in the feed.
 */
export const reset = (feed: Feed.Feed, name?: string): Effect.Effect<void, never, Database.Service> =>
  Effect.andThen(
    Effect.sync(() =>
      Annotation.update(feed, CursorsAnnotation, (cursors) => {
        for (const key of name === undefined ? Object.keys(cursors) : [name]) {
          cursors[key] = Feed.START;
        }
      }),
    ),
    Database.flush(),
  );

/**
 * Runs `pipeline` over the items of `feed` past the named pipeline's position, then moves the position past the last
 * item read. A run that fails leaves the position where it was, so the next run reads the same items again; a run
 * that finds nothing new runs the pipeline over an empty stream, so its stages still report.
 *
 * `source` is the feed, or a query for it (e.g. `Query.type(Mailbox).reference('feed')`), resolved to its first match.
 *
 * Ignores the batch a feed trigger hands its script: a run by hand and a reset trigger read the same way.
 */
export const feed = <F extends Filter.Any, E, R>(
  source: Feed.Feed | Query.Query<Feed.Feed>,
  { name, filter, pageSize = DEFAULT_PAGE_SIZE }: FeedOptions<F>,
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
    const start = cursor(feed, name);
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

    yield* pipeline(Stream.fromIterable(items));

    // A reset that landed while the run read is kept: advancing past it would skip the replay.
    if (last !== start && cursor(feed, name) === start) {
      Annotation.update(feed, CursorsAnnotation, (cursors) => {
        cursors[name] = last;
      });
      yield* Database.flush();
    }
    return { read: items.length, cursor: cursor(feed, name) };
  });
