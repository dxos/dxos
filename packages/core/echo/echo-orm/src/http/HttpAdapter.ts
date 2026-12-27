//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import * as Limits from '../Limits.ts';
import { toObjects, toSourceError } from '../page.ts';
import * as Row from '../Row.ts';
import { unsupported } from '../selection.ts';
import { type SortValue, compareSortKeys, toSortKey } from '../sortKey.ts';
import * as SourceAdapter from '../SourceAdapter.ts';
import { type Compiled, compile, spellKey } from './compile.ts';
import { toRow } from './record.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

export type HttpAdapterOptions = {
  baseUrl: string;
  profile: ServiceProfile.ServiceProfile;
  fetch: (request: Request) => Promise<Response>;
  /** The API key, sent with every request. */
  key?: string;
};

/** An adapter over the web API at `baseUrl`, which is read-only. */
export const make = (options: HttpAdapterOptions): SourceAdapter.SourceAdapter => ({
  // A web API lists neither its collections nor their fields.
  introspect: () => Effect.succeed({ tables: [] }),
  query: (request) => query(options, request),
  mutate: () => Effect.fail(new SourceAdapter.NotSupportedError({ message: 'A web API source is read-only' })),
  limits: () => ({ maxParams: options.profile.maxKeys, maxStatementBytes: 8_000, maxRowBytes: 1_000_000 }),
});

/** The service refused for rate or budget. */
class LimitedError extends Data.TaggedError('LimitedError')<{}> {}

type ReadError = SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError | LimitedError;

/** A row, and where to find it again: `token` names the page it came on, and `index` its place there. */
type Found = { row: Row.SqlRow; token: string; index: number };

/** A place in an answer, after which the rows of the next page come. */
type Position = { values: readonly SortValue[]; token: string; index: number };

/** The rows a read collects: `skip` of them are left out, and then `wanted` are kept. */
type Window = { position?: Position; skip: number; wanted: number };

/** The filters of one list; `split` holds the part of a longer filter that this list asks for. */
type Batch = {
  filters: readonly ServiceProfile.HttpFilter[];
  split?: { param: string; values: ReadonlySet<ServiceProfile.Scalar> };
};

/** What the readers of one query share. */
type Context = {
  request: SourceAdapter.SourceQuery;
  compiled: Compiled;
  profile: ServiceProfile.ServiceProfile;
  client: Client;
};

/** Appends to `found`, so that the rows before a refusal are kept; returns whether the service holds rows it cannot reach. */
type Read = (window: Window, found: Found[]) => Effect.Effect<boolean, ReadError>;

const query = (
  options: HttpAdapterOptions,
  request: SourceAdapter.SourceQuery,
): Effect.Effect<SourceAdapter.SourceAnswer, SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError> =>
  Effect.gen(function* () {
    const { mount } = request;
    const { profile } = options;
    const compiled = yield* Effect.fromResult(compile(request, profile));
    const { mapping, order, skip, limit } = compiled;
    const context: Context = { request, compiled, profile, client: makeClient(options, mount.name) };
    const position = request.after && (yield* Effect.fromResult(parsePosition(order, request.after)));
    const read = yield* Effect.fromResult(makeRead(context));

    const start = performance.now();
    const found: Found[] = [];
    // One row past the cap tells an answer that is cut from one that just fits.
    const window = { position, skip: position ? 0 : skip, wanted: Math.min(limit, Limits.MAX_PAGE_ROWS + 1) };
    const { state, unreached } = yield* read(window, found).pipe(
      Effect.map((unreached) => ({ state: 'ok' as const, unreached })),
      Effect.catchTag('LimitedError', () => Effect.succeed({ state: 'limited' as const, unreached: found.length > 0 })),
    );
    const sqlMs = performance.now() - start;

    const objects = yield* toObjects(
      request,
      mapping,
      found.map(({ row }) => row),
    );
    const kept = found.slice(0, objects.length);
    const positions = yield* readable(request, () =>
      kept.map(({ row, token, index }) => [...sortValuesOf(compiled, row), token, index]),
    );
    return {
      mapping,
      rows: kept.map(({ row }) => row),
      objects,
      positions,
      order: order.map(({ direction, integer }) => ({ direction, integer })),
      state: {
        mount: mount.name,
        state,
        truncated: compiled.truncated || unreached || kept.length < found.length,
        scan: false,
        sourceOrder: order.some(({ text }) => text),
        sqlMs,
      },
    };
  });

/** Chooses how to read: by key, from one list in the order of the service, or everything at once to order it here. */
const makeRead = (context: Context): Result.Result<Read, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const { compiled, profile } = context;
    const { keys, plan } = compiled;
    const ordered = plan.order.length > 0;
    const split = plan.filters.filter(({ values }) => values.length > profile.maxKeys);
    if (split.length > (keys ? 0 : 1)) {
      return yield* unsupported(`Query needs more than one list of over ${profile.maxKeys} values`);
    }

    if (keys) {
      // Each of these addresses another resource than a record.
      const usable = keys.filter((key) => key !== '' && key !== '.' && key !== '..');
      yield* checkRequests(Math.ceil(usable.length / keyBatchSize(profile)));
      return ordered ? sorted(context, readKeys(context, usable)) : readKeys(context, usable);
    }

    const [filter] = split;
    if (!filter) {
      return readList(context, [{ filters: plan.filters }], plan.order);
    }
    const batches = chunk(filter.values, profile.maxKeys).map((values): Batch => ({
      filters: plan.filters.map((other) => (other === filter ? { ...filter, values } : other)),
      split: { param: filter.param, values: new Set(values) },
    }));
    yield* checkRequests(batches.length);
    const readAll = readList(context, batches, []);
    return ordered ? sorted(context, readAll) : readAll;
  });

/** Reads lists one after another, each page by page. */
const readList =
  (
    { request, compiled, profile, client }: Context,
    batches: readonly Batch[],
    order: readonly ServiceProfile.HttpOrder[],
  ): Read =>
  (window, found) =>
    Effect.gen(function* () {
      const { plan, mapping } = compiled;
      const accepts = makeAccepts(request, compiled, batches);
      // A skip by page number would count the rows that are dropped here.
      const drops = compiled.firstKeyOf !== undefined || batches.length > 1;
      let skip = drops ? window.skip : 0;
      let place: Place | undefined = window.position
        ? yield* Effect.fromResult(resume(window.position, batches.length))
        : startAt(drops ? 0 : window.skip, profile);

      while (place && found.length < window.wanted) {
        const { batch, page, drop }: Place = place;
        // Page numbers count from the start, so their size cannot follow the limit, which may change between pages.
        const pageSize =
          drops || page.kind === 'number'
            ? profile.maxPageSize
            : Math.min(drop + window.wanted - found.length, profile.maxPageSize);
        if (page.kind === 'number' && page.page * pageSize > profile.maxOffset) {
          return true;
        }

        const { filters } = batches[batch];
        const answer: ServiceProfile.HttpRecords = yield* client.list({ ...plan, filters, order, page, pageSize });
        const token = tokenOf(batch, page);
        for (const [index, record] of answer.records.entries()) {
          if (index < drop) {
            continue;
          }
          const row = toRow(mapping, record);
          if (!(yield* readable(request, () => accepts(row, batch)))) {
            continue;
          }
          if (skip > 0) {
            skip--;
          } else if (found.length < window.wanted) {
            found.push({ row, token, index });
          }
        }
        place = nextPlace(place, answer, pageSize, batches.length);
      }
      return false;
    });

/** Reads records by key, in the order of `keys`. */
const readKeys =
  ({ request, compiled, profile, client }: Context, keys: readonly string[]): Read =>
  (window, found) =>
    Effect.gen(function* () {
      const { plan, mapping } = compiled;
      const { position } = window;
      if (position && position.token !== KEYS_TOKEN) {
        return yield* Effect.fromResult(misplaced());
      }

      const accepts = makeAccepts(request, compiled, []);
      const readBatch = (batch: readonly string[]) =>
        batch.length === 1 && plan.filters.length === 0
          ? client.one(plan.collection, batch[0], plan.select)
          : client.list({
              ...plan,
              filters: [{ param: profile.keyParam, op: 'in', values: batch }, ...plan.filters],
              order: [],
              pageSize: batch.length,
            });

      const size = keyBatchSize(profile);
      let skip = window.skip;
      for (
        let offset = position ? position.index + 1 : 0;
        offset < keys.length && found.length < window.wanted;
        offset += size
      ) {
        const batch = keys.slice(offset, offset + size);
        const { records } = yield* readBatch(batch);
        const rows = yield* readable(
          request,
          () =>
            new Map(
              records
                .map((record) => toRow(mapping, record))
                .filter((row) => accepts(row, 0))
                .map((row) => [spellKey(mapping, Row.keyOf(mapping, row)[0]), row]),
            ),
        );
        for (const [index, key] of batch.entries()) {
          const row = rows.get(key);
          if (!row) {
            continue;
          }
          if (skip > 0) {
            skip--;
          } else if (found.length < window.wanted) {
            found.push({ row, token: KEYS_TOKEN, index: offset + index });
          }
        }
      }
      return false;
    });

/** Reads every row with `readAll` and orders them here, as the service orders one request at a time. */
const sorted =
  ({ request, compiled }: Context, readAll: Read): Read =>
  ({ position, skip, wanted }, found) =>
    Effect.gen(function* () {
      if (position && position.token !== SORTED_TOKEN) {
        return yield* Effect.fromResult(misplaced());
      }
      if (wanted === 0) {
        return false;
      }

      const { order } = compiled;
      const toKeys = (values: readonly SortValue[]) =>
        values.map((value, slot) => toSortKey(value, order[slot].integer));
      const compare = (left: ReturnType<typeof toKeys>, right: ReturnType<typeof toKeys>): number =>
        order.reduce(
          (result, { direction }, slot) =>
            result || (direction === 'desc' ? -1 : 1) * compareSortKeys(left[slot], right[slot]),
          0,
        );

      // Not `found`, as a part of the rows is no first part of their order.
      const all: Found[] = [];
      const unreached = yield* readAll({ skip: 0, wanted: Number.POSITIVE_INFINITY }, all);
      const entries = yield* readable(request, () =>
        all.map(({ row }) => ({ row, keys: toKeys(sortValuesOf(compiled, row)) })),
      );
      const after = position && toKeys(position.values);
      found.push(
        ...entries
          .filter(({ keys }) => !after || compare(keys, after) > 0)
          .sort((left, right) => compare(left.keys, right.keys))
          .slice(skip, skip + wanted)
          .map(({ row }, index) => ({ row, token: SORTED_TOKEN, index })),
      );
      return unreached;
    });

/** The page a list goes on from, whose first `drop` records are left out. */
type Place = { batch: number; page: ServiceProfile.HttpPage; drop: number };

/** The tokens of the reads that have no page of a list to name. */
const KEYS_TOKEN = 'k:';
const SORTED_TOKEN = 's:';

/** `c<batch>:<cursor>`, with neither for the first; or `p:<page number>`. */
const tokenOf = (batch: number, page: ServiceProfile.HttpPage): string =>
  page.kind === 'number'
    ? `p:${page.page}`
    : `c${batch === 0 ? '' : batch}:${page.kind === 'cursor' ? page.cursor : ''}`;

const resume = (
  { token, index }: Position,
  batchCount: number,
): Result.Result<Place, SourceAdapter.UnsupportedQueryError> => {
  const drop = index + 1;
  const [, page] = /^p:([1-9]\d*)$/.exec(token) ?? [];
  if (page !== undefined && batchCount === 1) {
    return Result.succeed({ batch: 0, page: { kind: 'number', page: Number(page) }, drop });
  }
  const [, batch, cursor] = /^c(\d*):(.*)$/s.exec(token) ?? [];
  if (cursor === undefined || Number(batch) >= batchCount) {
    return misplaced();
  }
  return Result.succeed({
    batch: Number(batch),
    page: cursor === '' ? { kind: 'first' } : { kind: 'cursor', cursor },
    drop,
  });
};

const startAt = (skip: number, { maxPageSize }: ServiceProfile.ServiceProfile): Place =>
  skip === 0
    ? { batch: 0, page: { kind: 'first' }, drop: 0 }
    : { batch: 0, page: { kind: 'number', page: Math.floor(skip / maxPageSize) + 1 }, drop: skip % maxPageSize };

const nextPlace = (
  { batch, page, drop }: Place,
  { records, cursor, total }: ServiceProfile.HttpRecords,
  pageSize: number,
  batchCount: number,
): Place | undefined => {
  if (page.kind === 'number') {
    return records.length < pageSize || (total !== undefined && total <= page.page * pageSize)
      ? undefined
      : { batch, page: { kind: 'number', page: page.page + 1 }, drop: 0 };
  }
  // An empty page ends the list even with a cursor, which could go on for ever.
  if (cursor !== undefined && records.length > 0) {
    return { batch, page: { kind: 'cursor', cursor }, drop: Math.max(0, drop - records.length) };
  }
  return batch + 1 < batchCount ? { batch: batch + 1, page: { kind: 'first' }, drop: 0 } : undefined;
};

/** Tells the rows to keep: those whose ref shows a key asked for, each in the first batch that asks for it. */
const makeAccepts = (
  { mount, mounts = [] }: SourceAdapter.SourceQuery,
  { mapping, firstKeyOf }: Compiled,
  batches: readonly Batch[],
): ((row: Row.SqlRow, batch: number) => boolean) => {
  const refs = mapping.fields.filter((field) => field.kind === 'ref');
  const keysOf = (fields: typeof refs, row: Row.SqlRow): string[] =>
    fields.flatMap((field) =>
      Row.refTargetsOf([mount, ...mounts], field, row).map(({ mapping, key }) => spellKey(mapping, key[0])),
    );
  const singles = refs.filter((field) => !field.many && field.columns[0] === firstKeyOf?.path).slice(0, 1);

  return (row, batch) => {
    if (firstKeyOf && !keysOf(singles, row).some((key) => firstKeyOf.keys.has(key))) {
      return false;
    }
    const param = batches[batch]?.split?.param;
    const fields = refs.filter(({ filter }) => param !== undefined && filter === param);
    // A field that is no ref shows one value, which only one batch holds.
    if (fields.length === 0) {
      return true;
    }
    const keys = keysOf(fields, row);
    return batches.findIndex(({ split }) => keys.some((key) => split?.values.has(key))) === batch;
  };
};

/** The values a row sorts by, then its key. */
const sortValuesOf = ({ mapping, order }: Compiled, row: Row.SqlRow): SortValue[] => [
  ...order.slice(0, order.length - mapping.id.columns.length).map(({ path }) => toSortValue(path, row[path])),
  ...Row.keyOf(mapping, row).map(String),
];

const toSortValue = (path: string, value: unknown): SortValue => {
  if (value === null || value === undefined) {
    return null;
  }
  // SQL sources sort a boolean as a number too.
  const scalar = typeof value === 'boolean' ? Number(value) : value;
  if (!isSortValue(scalar)) {
    throw new Error(`Invalid sort value in ${path}`);
  }
  return scalar;
};

const isSortValue = (value: unknown): value is SortValue =>
  value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint';

const parsePosition = (
  order: Compiled['order'],
  after: readonly unknown[],
): Result.Result<Position, SourceAdapter.UnsupportedQueryError> => {
  const values = after.slice(0, order.length).filter(isSortValue);
  const [token, index, ...rest] = after.slice(order.length);
  const fits =
    values.length === order.length &&
    order.every(({ integer }, slot) => !integer || /^-?\d+$/.test(String(values[slot])));
  return fits &&
    typeof token === 'string' &&
    typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= 0 &&
    rest.length === 0
    ? Result.succeed({ values, token, index })
    : misplaced();
};

const misplaced = () => unsupported('Position does not fit the query');

const checkRequests = (count: number): Result.Result<void, SourceAdapter.UnsupportedQueryError> =>
  count > Limits.MAX_REQUESTS
    ? unsupported(`Query needs more than ${Limits.MAX_REQUESTS} requests`)
    : Result.succeed(undefined);

/** One page holds the records of every key of a batch. */
const keyBatchSize = ({ maxKeys, maxPageSize }: ServiceProfile.ServiceProfile): number =>
  Math.min(maxKeys, maxPageSize);

const chunk = <T>(values: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));

/** Runs `read`, which throws on a value the mapping cannot read, as `Row` does. */
const readable = <T>(
  { mount }: SourceAdapter.SourceQuery,
  read: () => T,
): Effect.Effect<T, SourceAdapter.SourceError> =>
  Effect.try({ try: read, catch: (cause) => toSourceError(mount, cause) });

type Client = {
  list(plan: ServiceProfile.HttpPlan): Effect.Effect<ServiceProfile.HttpRecords, ReadError>;
  /** Holds no record when the service has none with this id. */
  one(collection: string, id: string, select: readonly string[]): Effect.Effect<ServiceProfile.HttpRecords, ReadError>;
};

/** Sends the requests of one query, which are counted. */
const makeClient = ({ baseUrl, profile, fetch, key }: HttpAdapterOptions, mount: string): Client => {
  let sent = 0;
  const send = (request: Request) =>
    Effect.gen(function* () {
      yield* Effect.fromResult(checkRequests(++sent));
      return yield* Effect.tryPromise({
        try: (signal) => fetch(new Request(request, { signal })),
        catch: (cause) => new SourceAdapter.SourceError({ mount, message: `Request to ${profile.name} failed`, cause }),
      });
    });
  const read = (response: Response): Effect.Effect<ServiceProfile.HttpRecords, ReadError> =>
    profile.response(response).pipe(
      Effect.mapError(({ message, cause }) => new SourceAdapter.SourceError({ mount, message, cause })),
      Effect.flatMap((answer) => (answer === 'limited' ? Effect.fail(new LimitedError()) : Effect.succeed(answer))),
    );

  return {
    list: (plan) =>
      Effect.fromResult(profile.request(baseUrl, plan, key)).pipe(Effect.flatMap(send), Effect.flatMap(read)),
    one: (collection, id, select) =>
      send(profile.requestOne(baseUrl, collection, id, select, key)).pipe(
        Effect.flatMap((response) => (response.status === 404 ? Effect.succeed({ records: [] }) : read(response))),
      ),
  };
};
