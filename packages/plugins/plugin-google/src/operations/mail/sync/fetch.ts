//
// Copyright 2025 DXOS.org
//

import { addDays, format } from 'date-fns';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Option from 'effect/Option';
import * as Result from 'effect/Result';
import * as Stream from 'effect/Stream';

import { Blob } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { EmailStage } from '@dxos/pipeline-email';
import * as SyncStreamConfig from '@dxos/plugin-inbox/SyncStreamConfig';

import { GoogleMail } from '#apis';
import { GoogleMailApi, type GoogleMailApiError, type GoogleMailApiService } from '#services';

import { GoogleApiError } from '../../../errors.ts';
import { type AttachmentMetadata } from '../mapper.ts';

/**
 * Gmail's streaming-pipeline tuning; see {@link SyncStreamConfig.SyncStreamConfig}.
 *
 * `maxItemsPerRun` is sized for the smallest host that runs this sync — a 128 MB Cloudflare Workers
 * isolate — because it bounds the messages fetched, and so the ECHO documents held, per run.
 */
export const GOOGLE_SYNC_CONFIG = {
  listPageSize: 500,
  fetchConcurrency: 5,
  commitPageSize: 10,
  maxItemsPerRun: 100,
  dateChunkDays: 7,
} as const satisfies SyncStreamConfig.SyncStreamConfig;

//
// Fetch messages
//

export type FetchMessagesProps = {
  readonly userId: string;
  readonly label: string;
  /**
   * Forward/backward windows this run covers (from `Cursor.resolveWindows`); either may be absent.
   * Direction only sets the walk order over each `[start, end)`: forward oldest→newest (incremental
   * resume), backward newest→oldest (initial/backfill).
   */
  readonly windows: Cursor.Windows;
  readonly searchFilter?: string;
  /** Called with each enumerated id count and the window it came from, to accumulate the retrieval total. */
  readonly onEnumerated?: (count: number, direction: Cursor.Direction) => void;
  /**
   * Called once with the backward window's exact size, which then reports no page counts: the size covers
   * the whole remaining backfill, where pages stop at the run's cap.
   */
  readonly onEstimate?: (count: number) => void;
  /** The backward window's size is already known, so it reports neither page counts nor a size. */
  readonly backwardSized?: boolean;
  /** Called once per message retrieved (full fetch), to advance progress. */
  readonly onRetrieved?: () => void;
  /** Incremental delta's created message ids; when set, replaces the forward window (backward still runs). */
  readonly forwardIds?: readonly string[];
};

/**
 * Streams full Gmail messages for one bidirectional run: forward window ids then backward, concatenated
 * (cheap `listMessages`), each fetched in full (`getMessage`).
 *
 * Intentionally UNBOUNDED — the per-run cap belongs downstream of dedup. Boundary days get
 * re-enumerated and sort first within their window, so capping the raw id stream would spend the budget
 * re-fetching messages dedup then drops and stall the cursor past a dense boundary day. The caller caps
 * on post-dedup messages instead; its `Stream.take` halts this stream once the quota is met.
 * `Cursor.skipCommitted` drops already-committed ids before `getMessage`, so a re-listed boundary day
 * isn't downloaded.
 */
export const fetchMessages = (
  config: FetchMessagesProps,
): Stream.Stream<GoogleMail.Message, GoogleMailApiError, GoogleMailApi | Cursor.Service> =>
  Stream.unwrap(Effect.map(Cursor.Service, ({ dedupSet }) => fetchUncommitted(config, dedupSet)));

const fetchUncommitted = (
  config: FetchMessagesProps,
  dedupSet: ReadonlySet<string>,
): Stream.Stream<GoogleMail.Message, GoogleMailApiError, GoogleMailApi | Cursor.Service> => {
  // The backward count runs alongside the fetch, whose commits join `dedupSet`; the run subtracts what it takes, so the
  // count leaves out only what earlier runs committed.
  const committedAtStart = new Set(dedupSet);
  const idsFor = (window: Cursor.Window | undefined) =>
    window
      ? fetchMessageIds({
          userId: config.userId,
          label: config.label,
          direction: window.direction,
          start: window.start,
          end: window.end,
          searchFilter: config.searchFilter,
          onEnumerated:
            (window.direction === 'forward' || !config.backwardSized) && config.onEnumerated
              ? (count: number) => config.onEnumerated?.(count, window.direction)
              : undefined,
          isCommitted: (id) => (window.direction === 'backward' ? committedAtStart : dedupSet).has(id),
          onEstimate: window.direction === 'backward' && !config.backwardSized ? config.onEstimate : undefined,
        })
      : Stream.empty;

  // `after:` is day-granular, so the forward window re-lists `max`'s whole day; its messages older than the
  // window are left to the backward walk, since committing them oldest-first under the cap would drop `min`
  // past the rest of that day and strand it as already synced.
  const listed = (ids: Stream.Stream<string, GoogleMailApiError, GoogleMailApi>, floor = 0) =>
    ids.pipe(Stream.map((messageId) => ({ messageId, floor })));
  const forward = config.forwardIds
    ? listed(Stream.fromIterable(config.forwardIds))
    : listed(idsFor(config.windows.forward), config.windows.forward?.start.getTime());

  return Stream.concat(forward, listed(idsFor(config.windows.backward))).pipe(
    Cursor.skipCommitted('skip-committed', ({ messageId }) => messageId),
    Stream.mapEffect(
      ({ messageId, floor }) =>
        Effect.gen(function* () {
          const api = yield* GoogleMailApi;
          const message = yield* api
            .getMessage(config.userId, messageId)
            .pipe(Effect.withSpan('google-sync.fetch.message'));
          config.onRetrieved?.();
          return Number.parseInt(message.internalDate) < floor ? Option.none() : Option.some(message);
        }).pipe(
          // A message deleted before this fetch 404s forever and the token only advances on a clean run,
          // so failing here wedges the mailbox on that one id. Any other error must still fail, so the
          // durable retry re-fetches it rather than stranding it once the cursor advances.
          Effect.catchIf(
            (error) => error instanceof GoogleApiError && error.code === 404,
            (error) => {
              log.warn('gmail sync: message not found, skipping', { messageId, error });
              return Effect.succeed(Option.none<GoogleMail.Message>());
            },
          ),
        ),
      { concurrency: GOOGLE_SYNC_CONFIG.fetchConcurrency },
    ),
    // v4's `filterMap` signals the drop with a `Result`, not an `Option`.
    Stream.filterMap((message) => (Option.isSome(message) ? Result.succeed(message.value) : Result.failVoid)),
  );
};

type FetchMessageIdsProps = {
  readonly userId: string;
  readonly label: string;
  readonly direction: Cursor.Direction;
  /** Full [start, end) range to cover; the walk order within it is set by `direction`. */
  readonly start: Date;
  readonly end: Date;
  readonly searchFilter?: string;
  /** Called with each date chunk's enumerated id count, to accumulate the retrieval total. */
  readonly onEnumerated?: (count: number) => void;
  /** Called with the query's exact size, counted alongside the fetch, in place of page counts. */
  readonly onEstimate?: (count: number) => void;
  /** Whether an earlier run committed the id; a forward chunk's count leaves those out. */
  readonly isCommitted?: (id: string) => boolean;
};

/** Streams Gmail message ids over one window's `[start, end)` range in `direction` order. */
const fetchMessageIds = (config: FetchMessageIdsProps) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const api = yield* GoogleMailApi;

      // Only the forward walk chunks: it must emit oldest→newest so the cursor's high watermark
      // advances gap-free under a cap or crash — Gmail lists newest-first, so a naive walk would raise
      // `high` past unfetched older messages and strand them. Chunking bounds the in-memory reversal
      // that achieves this. The backward walk (initial sync/backfill) is a single un-chunked query:
      // Gmail's native newest-first order already is the descending backward order, so `low` only moves
      // down past committed territory.
      const chunks: Stream.Stream<DateChunk> =
        config.direction === 'forward'
          ? generateForwardChunks({
              start: config.start,
              end: config.end,
              chunkDays: GOOGLE_SYNC_CONFIG.dateChunkDays,
            })
          : Stream.make({ start: config.start, end: config.end });

      return Function.pipe(
        chunks,
        Stream.flatMap((dateChunk) => fetchMessagesForDateRange(api, dateChunk, config), {
          concurrency: 1,
        }),
      );
    }),
  );

/** The Gmail search the sync's `'all'` label lists: every mailbox but Spam, Trash, Drafts and Chats. */
export const ALL_MAIL_SCOPE = 'in:anywhere -in:spam -in:trash -in:drafts -in:chats';

const fetchMessagesForDateRange = (api: GoogleMailApiService, dateChunk: DateChunk, config: FetchMessageIdsProps) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const { userId, label, direction, searchFilter, onEnumerated, onEstimate, isCommitted } = config;

      // `'all'` → All Mail (incl. Sent) minus Spam/Trash/Drafts/Chats, so conversations are complete;
      // any other value restricts to that Gmail label.
      const folderScope = label === 'all' ? ALL_MAIL_SCOPE : `in:anywhere label:${label}`;
      // `before:` is day-granular and excludes the day it names. Forward internal chunk boundaries are
      // safe (covered by the older chunk's inclusive `after:`). But the backward window's `end` is
      // `low`'s exact timestamp when resuming backfill, so a mid-day `before:` would drop same-day
      // messages older than that moment — round it up one day; per-message ms precision (`dedupStage`'s
      // range check + dedup set) still filters that day's already-committed messages.
      const isBackwardWindow = direction === 'backward';
      const after = format(dateChunk.start, 'yyyy/MM/dd');
      const before = format(isBackwardWindow ? addDays(dateChunk.end, 1) : dateChunk.end, 'yyyy/MM/dd');
      const scope = `${folderScope} after:${after} before:${before}`;
      const query = searchFilter ? `${scope} ${searchFilter}` : scope;

      const listPage = (pageToken: string | undefined) =>
        api
          .listMessages(userId, query, GOOGLE_SYNC_CONFIG.listPageSize, pageToken)
          .pipe(Effect.withSpan('google-sync.fetch.list'));

      // Backward commits newest-first — Gmail's native page order — so stream each page's ids lazily.
      // A downstream `Stream.take` (the cap) then halts enumeration rather than paging through all of
      // `[horizon, low)` every run. `low` only moves down past committed territory, so an interrupted
      // page-stream resumes gap-free from the advanced `low`.
      if (direction === 'backward') {
        const listIds = (reportPages: boolean) =>
          Stream.paginate(undefined as string | undefined, (pageToken: string | undefined) =>
            Effect.gen(function* () {
              log('fetching message IDs', { query, pageToken });
              const { messages, nextPageToken } = yield* listPage(pageToken);
              const ids = (messages ?? []).map((message) => message.id);
              log('fetched message IDs', { count: ids.length, done: !nextPageToken });
              if (reportPages) {
                onEnumerated?.(ids.length);
              }
              return [ids, Option.fromNullishOr(nextPageToken)] as const;
            }),
          );
        if (!onEstimate) {
          return listIds(true);
        }

        // The size covers the whole remaining backfill, which the fetch (cut by the run's cap) never lists, so a
        // second listing counts it. Gmail's `resultSizeEstimate` would save the calls, but it is often near
        // one page however large the window is, and the harness counts the backlog down from this number, so the
        // count leaves out the committed mail a resumed window's day-rounded `before:` lists again.
        const count = listIds(false).pipe(
          Stream.filter((id) => !isCommitted?.(id)),
          Stream.runCount,
          Effect.tap((size) => Effect.sync(() => onEstimate(size))),
          Effect.catch((error) =>
            Effect.sync(() => log.warn('gmail sync: could not count the backfill window', { query, error })),
          ),
          Stream.fromEffect,
          Stream.drain,
        );
        // The run's cap interrupts both; a count it cuts short is not reported, and the next run counts again.
        return listIds(false).pipe(Stream.merge(count));
      }

      // Forward needs the whole chunk oldest-first so the cursor advances monotonically — Gmail
      // paginates newest-first, and reversing page-by-page would commit a newer page (raising the
      // cursor) before an older one from the same chunk, permanently skipping it on interrupt. So buffer
      // the chunk and reverse; `chunkDays` keeps it small enough to fit in memory.
      const messageIds: string[] = [];
      let pageToken: string | undefined;
      do {
        log('fetching message IDs', { query, pageToken });
        const { messages, nextPageToken } = yield* listPage(pageToken);
        messageIds.push(...(messages ?? []).map((message) => message.id));
        log('fetched message IDs', { count: messages?.length ?? 0, done: !nextPageToken });
        pageToken = nextPageToken;
      } while (pageToken);

      const orderedMessageIds = messageIds.slice().reverse();

      // Report this chunk's count before any full-message fetch, so the meter's total leads the advance. The
      // chunk re-lists `max`'s day, which an earlier run committed; those ids are skipped, so they are not counted.
      onEnumerated?.(orderedMessageIds.filter((id) => !isCommitted?.(id)).length);
      return Stream.fromIterable(orderedMessageIds);
    }),
  );

//
// Date range utilities
//

type DateChunk = {
  readonly start: Date;
  readonly end: Date;
};

type ForwardChunks = {
  /** Inclusive-ish lower bound (oldest) of the range to walk. */
  readonly start: Date;
  /** Exclusive upper bound (newest) of the range to walk. */
  readonly end: Date;
  readonly chunkDays: number;
};

/**
 * Emits contiguous `chunkDays`-wide windows spanning [start, end), oldest-first, so every day is covered
 * exactly once (day-granular `after:`/`before:` is exclusive at the upper bound). Only the forward walk
 * chunks — see {@link fetchMessageIds}.
 */
const generateForwardChunks = (config: ForwardChunks): Stream.Stream<DateChunk> =>
  Stream.unfold(config.start, (position: Date) =>
    Effect.gen(function* () {
      if (position >= config.end) {
        return undefined;
      }

      const chunkEnd = addDays(position, config.chunkDays);
      const end = chunkEnd > config.end ? config.end : chunkEnd;
      const chunk: DateChunk = { start: position, end };
      log('processing date chunk', {
        start: format(chunk.start, 'yyyy-MM-dd'),
        end: format(chunk.end, 'yyyy-MM-dd'),
      });
      return [chunk, end] as const;
    }),
  );

//
// Attachments
//

/**
 * Downloads each attachment's bytes via `GoogleMailApi.getAttachment`, decoding the base64url `data`
 * field. One failed download or decode error is logged and dropped rather than failing the whole
 * message — `Effect.try` wraps the decode step so a thrown error there is caught by `catchAll` below
 * rather than becoming an uncatchable defect that aborts the whole sync run.
 */
export const fetchAttachments = (
  userId: string,
  messageId: string,
  attachments: readonly AttachmentMetadata[],
): Effect.Effect<readonly EmailStage.Attachment[], never, GoogleMailApi> =>
  Effect.gen(function* () {
    const api = yield* GoogleMailApi;
    // Skip an attachment larger than the inline blob cap BEFORE downloading it. The default blob store
    // is inline (the EDGE operation runtime registers S3 without making it the default), so
    // `processAttachments` drops anything past this cap anyway — downloading it first only pulls tens of
    // MB into the 128 MB isolate, enough to end a run with "Worker exceeded memory limit.". `size` is
    // Gmail part metadata, known here without the download.
    const downloadable = attachments.filter((attachment) => {
      if (attachment.size > Blob.MAX_INLINE_SIZE) {
        log.info('gmail sync: skipping attachment past the inline blob cap', {
          messageId,
          attachmentId: attachment.attachmentId,
          size: attachment.size,
          limit: Blob.MAX_INLINE_SIZE,
        });
        return false;
      }
      return true;
    });
    const fetched = yield* Effect.forEach(
      downloadable,
      (attachment) =>
        api.getAttachment(userId, messageId, attachment.attachmentId).pipe(
          Effect.flatMap((body) =>
            // The single-arg form suffices: `catchAll` below discards the error regardless of its
            // shape, so there's no reason to map it to a specific type here.
            Effect.try((): EmailStage.Attachment => ({
              name: attachment.filename,
              mimeType: attachment.mimeType,
              size: attachment.size,
              bytes: Buffer.from(base64UrlToBase64(body.data ?? ''), 'base64'),
              contentId: attachment.contentId,
            })),
          ),
          Effect.catch((error) => {
            log.catch(error, { messageId, attachmentId: attachment.attachmentId });
            return Effect.succeed(undefined);
          }),
        ),
      { concurrency: GOOGLE_SYNC_CONFIG.fetchConcurrency },
    );

    return fetched.filter((attachment): attachment is EmailStage.Attachment => attachment !== undefined);
  });

/**
 * Normalizes RFC 4648 §5 base64url (Gmail's attachment/body encoding) to standard base64 with
 * padding. The browser `Buffer` polyfill (`@dxos/node-std`, used when this pipeline runs client-side)
 * does not implement the `'base64url'` encoding name that Node's own `Buffer` accepts — decoding via
 * `Buffer.from(data, 'base64url')` throws `Unknown encoding` there, so normalize and use `'base64'`.
 */
const base64UrlToBase64 = (data: string): string => {
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padding = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  return base64 + padding;
};
