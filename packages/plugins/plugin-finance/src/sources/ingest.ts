//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, type Type } from '@dxos/echo';
import * as Subscription from '@dxos/plugin-magazine/Subscription';

import { Finance } from '#types';

import * as Ledger from '../ledger/Ledger.ts';
import * as FinanceSpace from '../store/finance-space.ts';
import { shortVolume } from './finra.ts';
import { houseFilings } from './house.ts';
import { type FeedSpecsOptions, type TextFamily, feedSpecs, fetchFeed } from './rss.ts';
import { storyKey } from './text-item.ts';

/** What one source fetch yielded. */
export type SourceResult = {
  /** The ECHO feed it wrote to. */
  readonly feed: string;
  /** The upstream feed, file or endpoint. */
  readonly source: string;
  readonly fetched: number;
  readonly added: number;
  readonly error?: string;
};

/** One result as a run-log line. */
export const formatResult = ({ feed, source, fetched, added, error }: SourceResult): string =>
  `  ${feed.padEnd(20)} ${source.padEnd(46)} ${error ? `FAILED ${error}` : `${String(fetched).padStart(5)} fetched ${String(added).padStart(5)} new`}`;

/** What an ingest hands each {@link ResearchSource}. */
export type IngestContext = {
  /** ISO day the source reads back to. */
  readonly since: string;
  /** Records a result without a fetch, e.g. a lookup that failed before any feed was read. */
  readonly report: (result: SourceResult) => void;
  /** Runs one fetch and appends what it yielded to the named feed, deduped on each item's foreign key. */
  readonly run: <T extends Type.AnyObj>(
    feed: string,
    source: string,
    type: T,
    fetch: Effect.Effect<ReadonlyArray<Type.InstanceType<T>>, { readonly message: string }>,
    alsoKeyedBy?: (item: Type.InstanceType<T>) => string[],
  ) => Effect.Effect<void, never, Database.Service>;
  /** The observations a feed already holds. */
  readonly stored: (feed: string) => Effect.Effect<Finance.Observation[], never, Database.Service>;
};

/**
 * A group of upstream sources an ingest runs. plugin-finance contributes the keyless text, FINRA and House sources;
 * data plugins (plugin-edgar, plugin-yahoo) contribute theirs, since this plugin cannot depend on them.
 */
export type ResearchSource = {
  /** The name `IngestOptions.only` selects it by. */
  readonly group: string;
  /** Fetches every upstream source of the group into its feeds; a failing fetch is reported, never raised. */
  readonly ingest: (context: IngestContext) => Effect.Effect<void, never, Database.Service>;
};

/** Options for {@link ingest}. */
export type IngestOptions = FeedSpecsOptions & {
  /** ISO day the structured sources read back to (default 31 days ago). */
  readonly since?: string;
  /** The sources to run (default {@link builtInSources}). */
  readonly sources?: ReadonlyArray<ResearchSource>;
  /** Which source groups run (default all). */
  readonly only?: ReadonlyArray<string>;
  /** Called with each source's result as it lands. */
  readonly onResult?: (result: SourceResult) => void;
};

const daysAgo = (days: number): string => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** News, press-release, central-bank, Reddit and crypto feeds, as magazine posts. */
export const textSource = (options: FeedSpecsOptions = {}): ResearchSource => ({
  group: 'text',
  ingest: Effect.fn('textSource.ingest')(function* ({ run }: IngestContext) {
    const fetchedAt = new Date().toISOString();
    for (const spec of feedSpecs(options)) {
      yield* run<typeof Subscription.Post>(
        spec.family satisfies TextFamily,
        spec.id,
        Subscription.Post,
        fetchFeed(spec, fetchedAt),
        (post) => [storyKey({ title: post.title ?? '', publisher: post.author ?? '' })],
      );
      // Google News throttles bursts; Reddit allows an unauthenticated client about one feed a minute.
      yield* Effect.sleep(spec.family === 'reddit' ? '65 seconds' : '300 millis');
    }
  }),
});

/** FINRA's daily short-sale volume files. */
export const finraSource: ResearchSource = {
  group: 'finra',
  ingest: Effect.fn('finraSource.ingest')(function* ({ since, run }: IngestContext) {
    // FINRA publishes trading days only.
    const days = Array.from({ length: 45 }, (_, index) => daysAgo(index + 1)).filter(
      (day) => day >= since && ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()),
    );
    for (const day of days) {
      yield* run('finra-short-volume', day, Finance.Observation, shortVolume(day));
    }
  }),
};

/** House periodic transaction reports. */
export const houseSource: ResearchSource = {
  group: 'house',
  ingest: Effect.fn('houseSource.ingest')(function* ({ since, run }: IngestContext) {
    // Each year's reports are in that year's archive, so a lookback across New Year reads every year it spans.
    const last = new Date().getUTCFullYear();
    const first = Number(since.slice(0, 4));
    for (let year = Number.isInteger(first) ? Math.min(first, last) : last; year <= last; year++) {
      yield* run('house-disclosures', `${year}FD.zip`, Finance.Observation, houseFilings(year, since));
    }
  }),
};

/** The sources this plugin owns. */
export const builtInSources = (options: FeedSpecsOptions = {}): ResearchSource[] => [
  textSource(options),
  finraSource,
  houseSource,
];

/**
 * Ingests every source into its ECHO feed, deduped on each item's foreign key (and, for posts, on the story, since
 * one article reaches several feeds): text feeds become magazine posts, structured data becomes observations. A
 * source that fails is reported and skipped. Reruns add only what is new.
 */
export const ingest = (options: IngestOptions = {}): Effect.Effect<SourceResult[], never, Database.Service> =>
  Effect.gen(function* () {
    const since = options.since ?? daysAgo(31);
    const sources = options.sources ?? builtInSources(options);
    const only = options.only ? new Set(options.only) : undefined;
    const results: SourceResult[] = [];
    const report = (result: SourceResult) => {
      results.push(result);
      options.onResult?.(result);
    };

    const context: IngestContext = {
      since,
      report,
      run: (feedName, source, type, fetch, alsoKeyedBy) =>
        Effect.gen(function* () {
          const feed = yield* FinanceSpace.feedFor(feedName);
          const outcome = yield* fetch.pipe(Effect.result);
          if (outcome._tag === 'Failure') {
            report({ feed: feedName, source, fetched: 0, added: 0, error: outcome.failure.message });
            return;
          }
          const added = yield* Ledger.appendNew(feed, type, outcome.success, alsoKeyedBy);
          report({ feed: feedName, source, fetched: outcome.success.length, added });
        }),
      stored: (feedName) =>
        Effect.gen(function* () {
          return yield* Ledger.items(yield* FinanceSpace.feedFor(feedName), Finance.Observation);
        }),
    };

    for (const source of sources) {
      if (!only || only.has(source.group)) {
        yield* source.ingest(context);
      }
    }

    return results;
  });

/**
 * Opens the persistent finance space under `dataRoot` (as `plugin-finance:run` does) and ingests into it, so a data
 * plugin's own ingest task fills the same feeds that extraction reads; the client closes when it returns.
 */
export const ingestInto = (dataRoot: string, options: IngestOptions = {}): Effect.Effect<SourceResult[]> =>
  Effect.gen(function* () {
    const { db } = yield* FinanceSpace.open(dataRoot);
    return yield* ingest(options).pipe(Effect.provide(Database.layer(db)));
  }).pipe(Effect.scoped);

/** The feeds holding text items, which extraction reads through the model. */
export const TEXT_FEEDS: ReadonlyArray<TextFamily> = ['news', 'press-releases', 'central-banks', 'reddit', 'crypto'];

/** The feeds holding structured rows, which become facts without a model, whichever plugin's source fills them. */
export const DATA_FEEDS: ReadonlyArray<string> = [
  'sec-filings',
  'sec-insider-trades',
  'sec-13f',
  'prices',
  'finra-short-volume',
  'house-disclosures',
];
