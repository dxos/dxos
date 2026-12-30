//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Clock from 'effect/Clock';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import * as Limits from '../Limits.ts';
import * as Mount from '../Mount.ts';
import { toObjects, toSourceError } from '../page.ts';
import * as Row from '../Row.ts';
import { unsupported } from '../selection.ts';
import { type SortValue, compareSortKeys, toSortKey } from '../sortKey.ts';
import * as SourceAdapter from '../SourceAdapter.ts';
import { type Check, type Compiled, type ValueField, compile, spellKey } from './compile.ts';
import { makeProbe, refusedValue, unknownNames, without } from './probe.ts';
import { toRow } from './record.ts';
import * as RecordCache from './RecordCache.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

export type HttpAdapterOptions = {
  baseUrl: string;
  profile: ServiceProfile.ServiceProfile;
  fetch: (request: Request) => Promise<Response>;
  /** The API key, sent with every request, which must then go over https or to this machine. */
  key?: string;
  /**
   * How long, in milliseconds, a record the service gave stands in for a read of it by its key; 30 s unless set, and
   * 0 asks the service every time. A query that follows a ref of a row a list just held then costs no request.
   */
  recordTtl?: number;
};

/** An adapter over the web API at `baseUrl`, which is read-only. */
export const make = (options: HttpAdapterOptions): SourceAdapter.SourceAdapter => {
  const cache = RecordCache.make(options.recordTtl);
  return {
    // A web API lists neither its collections nor their fields.
    introspect: () => Effect.succeed({ tables: [] }),
    query: (request) => query(options, cache, request),
    mutate: () => Effect.fail(new SourceAdapter.NotSupportedError({ message: 'A web API source is read-only' })),
    limits: () => ({
      maxParams: options.profile.maxKeys,
      maxStatementBytes: 8_000,
      maxRowBytes: 1_000_000,
      maxKeys: Limits.MAX_REQUESTS * keyBatchSize(options.profile),
    }),
    joinless: true,
  };
};

/**
 * Checks `mount` on its own, and when it has no issue asks the service whether it takes every collection, field,
 * filter, search and sort that the mount names. `typenames` are the types of the other mounts its refs point at.
 * A clean mount costs one request for each type, and each refusal of a type costs it at most one more. A refusal of
 * unknown names lists those the service has, so there are two at most, one for fields and one for filters and sorts.
 * The values sent are made up, so a refusal of one is a warning, and there can be one for each filter. A type that
 * needs more than `Limits.MAX_REQUESTS` requests is an error.
 */
export const check = (
  options: HttpAdapterOptions,
  mount: Mount.Mount,
  validateOptions?: Mount.ValidateOptions,
): Effect.Effect<Mount.Issue[], SourceAdapter.SourceError> =>
  Effect.gen(function* () {
    const issues = [...Mount.validateStructure(mount, validateOptions), ...Mount.validateReadOnly(mount)];
    if (issues.length > 0) {
      return issues;
    }
    for (const [index, mapping] of mount.types.entries()) {
      const report: Report = (severity, message) => issues.push({ severity, path: `types.${index}`, message });
      const isLimited = yield* checkType(options, mount, mapping, report).pipe(
        Effect.as(false),
        Effect.catchTags({
          UnsupportedQueryError: ({ message }) => Effect.sync(() => report('error', message)).pipe(Effect.as(false)),
          LimitedError: () => Effect.succeed(true),
        }),
      );
      if (isLimited) {
        report('error', 'The service refused for rate or budget, so this type and those after it are not checked');
        break;
      }
    }
    return issues;
  });

type Report = (severity: Mount.Issue['severity'], message: string) => void;

const checkType = (
  options: HttpAdapterOptions,
  mount: Mount.Mount,
  mapping: Mount.TypeMapping,
  report: Report,
): Effect.Effect<void, ReadError> =>
  Effect.gen(function* () {
    const client = makeClient(options, mount.name);
    let probe = makeProbe(mount, mapping);
    const read = new Set<ServiceProfile.ValidNames['of']>();
    // Each kind of names is listed in a refusal of its own, and with both read there is no name left to ask about.
    while (read.size < 2) {
      const refusal = yield* client.probe({
        collection: mapping.table,
        ...probe,
        page: { kind: 'first' },
        pageSize: 1,
      });
      if (refusal === undefined) {
        return;
      }
      const valid = options.profile.validNames(refusal);
      const unknown = valid ? unknownNames(probe, valid) : [];
      if (valid && unknown.length > 0) {
        const list = valid.names.join(', ');
        unknown.forEach((name) => report('error', `Service does not take ${name}: the names it takes are ${list}`));
        read.add(valid.of);
        probe = without(probe, { of: valid.of, names: unknown });
        continue;
      }
      const param = valid ? undefined : refusedValue(probe, refusal);
      if (param === undefined) {
        report('error', `Service does not take ${mapping.table}: ${refusal}`);
        return;
      }
      report('warning', `Service does not take the value tried for ${param}: ${refusal}`);
      probe = without(probe, { of: 'filter', names: [param] });
    }
  });

/** The service refused for rate or budget. */
class LimitedError extends Data.TaggedError('LimitedError')<{}> {}

type ReadError = SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError | LimitedError;

/**
 * A row, and where to go on after it: `token` names a page, and `index` the last record of it to leave out.
 * That is the row itself, or -1 where a read stopped before the page.
 */
type Found = { row: Row.SqlRow; token: string; index: number };

/** A place in an answer, after which the rows of the next page come. */
type Position = { values: readonly SortValue[]; token: string; index: number };

/** The rows a read collects: `skip` of them are left out, and then `wanted` are kept; `whole` refuses a part of them. */
type Window = { position?: Position; skip: number; wanted: number; whole?: boolean };

/** The filters of one list; `split` holds the part of a longer filter that this list asks for. */
type Batch = {
  filters: readonly ServiceProfile.HttpFilter[];
  split?: {
    param: string;
    values: ReadonlySet<ServiceProfile.Scalar>;
    /** The text field that shows which list a row belongs to, as the service may match it in several. */
    textField?: ValueField;
  };
};

/** What the readers of one query share. */
type Context = {
  request: SourceAdapter.SourceQuery;
  compiled: Compiled;
  profile: ServiceProfile.ServiceProfile;
  client: Client;
  cache: RecordCache.RecordCache;
  /** When the query began, which every record it reads is dated by. */
  now: number;
};

type ReadResult = {
  /** Matching rows may be missing. */
  cut: boolean;
  /** The rows that match, where the service counts the same ones. */
  total?: number;
};

/** Appends to `found`. */
type Read = (window: Window, found: Found[]) => Effect.Effect<ReadResult, ReadError>;

const query = (
  options: HttpAdapterOptions,
  cache: RecordCache.RecordCache,
  request: SourceAdapter.SourceQuery,
): Effect.Effect<SourceAdapter.SourceAnswer, SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError> =>
  Effect.gen(function* () {
    const { mount } = request;
    const { profile } = options;
    const compiled = yield* Effect.fromResult(compile(request, profile));
    const { mapping, order, skip, limit } = compiled;
    const now = yield* Clock.currentTimeMillis;
    const context: Context = { request, compiled, profile, client: makeClient(options, mount.name), cache, now };
    const position = request.after && (yield* Effect.fromResult(parsePosition(order, request.after)));
    const { read, ordersHere } = yield* Effect.fromResult(makeRead(context));

    const start = performance.now();
    const found: Found[] = [];
    // One row past the cap tells an answer that is cut from one that just fits.
    const window = { position, skip: position ? 0 : skip, wanted: Math.min(limit, Limits.MAX_PAGE_ROWS + 1) };
    const { state, cut, total, records } = yield* read(window, found).pipe(
      Effect.map((result) => ({ total: undefined, ...result, state: 'ok' as const, records: found })),
      // A source that is refused gives no rows, so that a retry of the page passes over none.
      Effect.catchTag('LimitedError', () =>
        Effect.succeed({ state: 'limited' as const, cut: false, total: undefined, records: [] }),
      ),
    );
    const sqlMs = performance.now() - start;

    const { objects, kept: indices } = yield* toObjects(
      request,
      mapping,
      records.map(({ row }) => row),
    );
    const kept = indices.map((index) => records[index]);
    const positions = yield* readable(request, () =>
      kept.map(({ row, token, index }) => [...sortValuesOf(compiled, row), token, index]),
    );
    const truncated = compiled.truncated || cut || kept.length < records.length;
    return {
      mapping,
      rows: kept.map(({ row }) => row),
      objects,
      positions,
      order: order.map(({ direction, integer }) => ({ direction, integer })),
      ...(total !== undefined && !truncated && { total }),
      state: {
        mount: mount.name,
        state,
        truncated,
        scan: false,
        sourceOrder: !ordersHere && order.some(({ text }) => text),
        sqlMs,
      },
    };
  });

/** Chooses how to read: by key, from one list in the order of the service, or everything at once to order it here. */
const makeRead = (
  context: Context,
): Result.Result<{ read: Read; ordersHere: boolean }, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const { compiled, profile } = context;
    const { keys, plan } = compiled;
    const ordered = plan.order.length > 0;
    const mostOf = ({ param }: ServiceProfile.HttpFilter): number =>
      profile.maxValues?.(plan.collection, param) ?? profile.maxKeys;
    const split = plan.filters.filter((filter) => filter.values.length > mostOf(filter));
    if (split.length > (keys ? 0 : 1)) {
      return yield* unsupported('Query needs more than one list of more values than the service takes in one');
    }

    if (keys) {
      // Each of these addresses another resource than a record.
      const usable = keys.filter((key) => key !== '' && key !== '.' && key !== '..');
      yield* checkRequests(Math.ceil(usable.length / keyBatchSize(profile)));
      const readUsable = readKeys(context, usable);
      return { read: ordered ? sorted(context, readUsable) : readUsable, ordersHere: ordered };
    }

    const [filter] = split;
    if (!filter) {
      // The service sorts by a parameter of its own, which need not agree with the joined text the rows show.
      if (compiled.order.some(({ field }) => field?.kind === 'concat' && field.columns.length > 1)) {
        return yield* unsupported('Query order names a field of several columns, which the service cannot sort by');
      }
      return { read: readList(context, [{ filters: plan.filters }], plan.order), ordersHere: false };
    }
    // A code of an enum has no case, so one list alone matches it.
    const textField = compiled.checks.find((check) => check.filter === filter && check.field.kind === 'column')?.field;
    const batches = chunk(filter.values, mostOf(filter)).map((values): Batch => ({
      filters: plan.filters.map((other) => (other === filter ? { ...filter, values } : other)),
      split: { param: filter.param, values: new Set(values), textField },
    }));
    yield* checkRequests(batches.length);
    const readAll = readList(context, batches, []);
    return { read: ordered ? sorted(context, readAll) : readAll, ordersHere: ordered };
  });

/** Reads lists one after another, each page by page. */
const readList =
  (
    { request, compiled, profile, client, cache, now }: Context,
    batches: readonly Batch[],
    order: readonly ServiceProfile.HttpOrder[],
  ): Read =>
  (window, found) =>
    Effect.gen(function* () {
      const { plan, mapping } = compiled;
      const scope = RecordCache.scopeOf(plan.collection, plan.select);
      const judge = makeJudge(request, compiled, batches);
      // A skip by page number would count the rows that are dropped here.
      const drops = compiled.firstKeyOf !== undefined || compiled.checks.length > 0 || batches.length > 1;
      let skip = drops ? window.skip : 0;
      let cut = false;
      let total: number | undefined;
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
          return { cut: true };
        }
        const last = found.at(-1);
        if (client.isSpent() && last && !window.whole) {
          // Going on from the last row would scan the same records again, and might never reach the next match.
          found[found.length - 1] = { ...last, token: tokenOf(batch, page), index: drop - 1 };
          return { cut: true };
        }

        const { filters } = batches[batch];
        const answer: ServiceProfile.HttpRecords | undefined = yield* client
          .list({ ...plan, filters, order, page, pageSize })
          .pipe(
            // A service may refuse a later page alone, as OpenAlex does with no key, and the rows read so far hold.
            // A read that must be whole cannot stand on a part: its order is of all the rows.
            Effect.catchTag('SourceError', (error) =>
              last && !window.whole ? Effect.succeed(undefined) : Effect.fail(error),
            ),
          );
        if (!answer) {
          if (last) {
            found[found.length - 1] = { ...last, token: tokenOf(batch, page), index: drop - 1 };
          }
          return { cut: true };
        }
        // The service also counts the rows that are dropped here.
        total = drops ? undefined : answer.total;
        cut ||= answer.cut === true;
        const token = tokenOf(batch, page);
        for (const [index, record] of answer.records.entries()) {
          if (index < drop) {
            continue;
          }
          if (found.length === window.wanted) {
            break;
          }
          const row = toRow(mapping, record);
          const verdict = yield* readable(request, () => {
            cache.set(scope, spellKey(mapping, Row.keyOf(mapping, row)[0]), record, now);
            return judge(row, batch);
          });
          if (verdict !== 'keep') {
            cut ||= verdict === 'hidden';
          } else if (skip > 0) {
            skip--;
          } else {
            found.push({ row, token, index });
          }
        }
        place = nextPlace(place, answer, pageSize, batches.length);
      }
      return { cut, total };
    });

/** Reads records by key, in the order of `keys`. */
const readKeys =
  ({ request, compiled, profile, client, cache, now }: Context, keys: readonly string[]): Read =>
  (window, found) =>
    Effect.gen(function* () {
      const { plan, mapping } = compiled;
      const scope = RecordCache.scopeOf(plan.collection, plan.select);
      /** The records of a batch the service gave a moment ago, when it gave them all and nothing filters them. */
      const recall = (batch: readonly string[]): Record<string, unknown>[] | undefined => {
        if (plan.filters.length > 0) {
          return undefined;
        }
        const records: Record<string, unknown>[] = [];
        for (const key of batch) {
          const record = cache.get(scope, key, now);
          if (!record) {
            return undefined;
          }
          records.push(record);
        }
        return records;
      };
      const start = yield* Effect.fromResult(resumeKeys(mapping, keys, window.position));
      const token = isAscending(mapping, keys) ? ASCENDING_KEYS_TOKEN : KEYS_TOKEN;

      const judge = makeJudge(request, compiled, []);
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
      let cut = false;
      for (let offset = start; offset < keys.length && found.length < window.wanted; offset += size) {
        const batch = keys.slice(offset, offset + size);
        const recalled = recall(batch);
        const { records, ...read } = recalled ? { records: recalled } : yield* readBatch(batch);
        // A search that gave up early has not said the rest are absent.
        cut ||= 'cut' in read && read.cut === true;
        const rows = yield* readable(
          request,
          () =>
            new Map(
              records
                .map((record) => ({ record, row: toRow(mapping, record) }))
                .map(({ record, row }) => {
                  const key = spellKey(mapping, Row.keyOf(mapping, row)[0]);
                  // A record that was recalled keeps its date, or reads close together would keep it for ever.
                  if (!recalled) {
                    cache.set(scope, key, record, now);
                  }
                  return { key, row, verdict: judge(row, 0) };
                })
                .filter(({ verdict }) => verdict !== 'drop')
                .map(({ key, ...entry }) => [key, entry]),
            ),
        );
        for (const [index, key] of batch.entries()) {
          const { row, verdict } = rows.get(key) ?? {};
          if (!row) {
            continue;
          }
          if (verdict === 'hidden') {
            cut = true;
          } else if (skip > 0) {
            skip--;
          } else if (found.length < window.wanted) {
            found.push({ row, token, index: offset + index });
          }
        }
      }
      return { cut };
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
        return { cut: false };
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
      const { cut } = yield* readAll({ skip: 0, wanted: Number.POSITIVE_INFINITY, whole: true }, all);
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
      return { cut };
    });

/** The page a list goes on from, whose first `drop` records are left out. */
type Place = { batch: number; page: ServiceProfile.HttpPage; drop: number };

/** The tokens of the reads that have no page of a list to name. */
const KEYS_TOKEN = 'k:';
/** The keys were in ascending order, so a key has a place among them even when it is gone. */
const ASCENDING_KEYS_TOKEN = 'k:asc';
const SORTED_TOKEN = 's:';

/** `c<batch>:<cursor>`, with neither for the first; or `p:<page number>`. */
const tokenOf = (batch: number, page: ServiceProfile.HttpPage): string =>
  page.kind === 'number'
    ? `p:${page.page}`
    : `c${batch === 0 ? '' : batch}:${page.kind === 'cursor' ? page.cursor : ''}`;

/** The index in `keys` to go on from; the key of the position finds it, as the list may have changed since. */
const resumeKeys = (
  mapping: Mount.TypeMapping,
  keys: readonly string[],
  position: Position | undefined,
): Result.Result<number, SourceAdapter.UnsupportedQueryError> => {
  if (!position) {
    return Result.succeed(0);
  }
  const { token, values } = position;
  if (token !== KEYS_TOKEN && token !== ASCENDING_KEYS_TOKEN) {
    return misplaced();
  }
  const key = spellKey(mapping, String(values.at(-1)));
  const place = keys.indexOf(key);
  if (place !== -1) {
    return Result.succeed(place + 1);
  }
  // Both lists must be sorted: the few keys left of an unsorted one can look so by chance.
  if (token !== ASCENDING_KEYS_TOKEN || !isAscending(mapping, keys)) {
    return misplaced();
  }
  const next = keys.findIndex((candidate) => compareKeys(mapping, candidate, key) > 0);
  return Result.succeed(next === -1 ? keys.length : next);
};

const isAscending = (mapping: Mount.TypeMapping, keys: readonly string[]): boolean =>
  keys.every((key, index) => index === 0 || compareKeys(mapping, keys[index - 1], key) < 0);

/** Compares two keys spelled for the service, integers by their value. */
const compareKeys = (mapping: Mount.TypeMapping, left: string, right: string): number => {
  const prefix = spellKey(mapping, '').length;
  const toKey = (key: string) => toSortKey(key.slice(prefix), mapping.id.kind === 'integer');
  return compareSortKeys(toKey(left), toKey(right));
};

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

/** `hidden` is a row that matches and cannot be returned, which cuts the answer. */
type Verdict = 'keep' | 'drop' | 'hidden';

/** Tells the rows to keep: those that show the text or the key asked for, each in the first batch that asks for it. */
const makeJudge = (
  { mount, mounts = [], spaceId }: SourceAdapter.SourceQuery,
  { mapping, firstKeyOf, checks }: Compiled,
  batches: readonly Batch[],
): ((row: Row.SqlRow, batch: number) => Verdict) => {
  const refs = mapping.fields.filter((field) => field.kind === 'ref');
  const keysOf = (fields: typeof refs, row: Row.SqlRow): string[] =>
    fields.flatMap((field) =>
      Row.refTargetsOf([mount, ...mounts], field, row).map(({ mapping, key }) => spellKey(mapping, key[0])),
    );
  const singles = refs.filter((field) => !field.many && field.columns[0] === firstKeyOf?.path).slice(0, 1);

  const match = (row: Row.SqlRow, batch: number): Verdict => {
    if (firstKeyOf && !keysOf(singles, row).some((key) => firstKeyOf.keys.has(key))) {
      return 'drop';
    }
    if (!checks.every((check) => passes(check, row))) {
      return 'drop';
    }
    const { param, textField, values } = batches[batch]?.split ?? {};
    if (textField) {
      const shown = Row.readValue(textField, row);
      return typeof shown === 'string' && values?.has(shown) ? 'keep' : 'drop';
    }
    const fields = refs.filter(({ filter }) => param !== undefined && filter === param);
    // A field that is no ref shows one value, which only one batch holds.
    if (fields.length === 0) {
      return 'keep';
    }
    const keys = keysOf(fields, row);
    const first = batches.findIndex(({ split }) => keys.some((key) => split?.values.has(key)));
    // Which batches match a hidden key is unknown, so the row could come twice.
    return first === -1 ? 'hidden' : first === batch ? 'keep' : 'drop';
  };

  return (row, batch) => {
    const verdict = match(row, batch);
    return verdict === 'keep' && !Row.isAddressable(mount, mapping, row, { mounts, spaceId }) ? 'hidden' : verdict;
  };
};

/** Whether what the row shows passes the filter as ECHO compares it. */
const passes = ({ field, filter: { op, values } }: Check, row: Row.SqlRow): boolean => {
  const shown = Row.readValue(field, row);
  const isListed = values.some((value) => (field.kind === 'enum' ? field.values[Number(value)] : value) === shown);
  return isListed !== (op === 'neq');
};

/** The values a row sorts by, then its key. */
const sortValuesOf = ({ mapping, order }: Compiled, row: Row.SqlRow): SortValue[] => [
  ...order.flatMap(({ field }) => (field ? [toSortValue(field, row)] : [])),
  ...Row.keyOf(mapping, row).map(String),
];

/** The value the row shows, in the form in which SQL sources sort it, as the two are merged. */
const toSortValue = (field: ValueField, row: Row.SqlRow): SortValue => {
  const value = Row.readValue(field, row);
  // JSON writes a number that is not finite as null, in the row and in a cursor.
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
    return null;
  }
  const isTime = field.kind === 'column' && (field.codec === 'unix-ms' || field.codec === 'unix-s');
  const scalar = isTime ? Date.parse(String(value)) : typeof value === 'boolean' ? Number(value) : value;
  if (!isSortValue(scalar)) {
    throw new Error(`Invalid sort value in ${field.field}`);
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
    index >= -1 &&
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

/** A request as the profile built it, and its answer. */
type Exchange = { request: Request; response: Response };

type Client = {
  /** No request is left. */
  isSpent(): boolean;
  list(plan: ServiceProfile.HttpPlan): Effect.Effect<ServiceProfile.HttpRecords, ReadError>;
  /** Holds no record when the service has none with this id. */
  one(collection: string, id: string, select: readonly string[]): Effect.Effect<ServiceProfile.HttpRecords, ReadError>;
  /** What the service says when it does not take `plan`. */
  probe(plan: ServiceProfile.HttpPlan): Effect.Effect<string | undefined, ReadError>;
};

/**
 * Sends the requests of one query, or of the check of one type, which are counted.
 * Its errors carry no `cause`: that of a request can hold its URL, and so the API key, and errors are logged.
 */
const makeClient = ({ baseUrl, profile, fetch, key }: HttpAdapterOptions, mount: string): Client => {
  let sent = 0;
  const toError = (collection: string, text: string) =>
    new SourceAdapter.SourceError({
      mount,
      message: `Request to ${profile.name} for ${collection} failed: ${redact(text, key, profile.keyName)}`,
    });
  // The key goes first, as a URL that is cut at a space in the key would leave the rest of it.
  const toFetchError = (collection: string, text: string) =>
    toError(collection, withoutUrls(redact(text, key, profile.keyName)));
  // The text of the throw is left out, as it can quote a `baseUrl` that holds a password.
  const build = <T>(collection: string, make: () => T) =>
    Effect.try({ try: make, catch: () => toError(collection, 'the request cannot be built') });

  const send = (collection: string, request: Request): Effect.Effect<Exchange, ReadError> =>
    Effect.gen(function* () {
      if (key !== undefined && !isPrivate(new URL(request.url))) {
        return yield* Effect.fail(toError(collection, 'an API key is sent over https alone'));
      }
      yield* Effect.fromResult(checkRequests(++sent));
      const response = yield* Effect.tryPromise({
        // A redirect could take the key to another host, or off https; Cloudflare Workers refuse `error` here.
        try: (signal) => fetch(new Request(request, { signal, ...(key !== undefined && { redirect: 'manual' }) })),
        catch: (cause) => toFetchError(collection, cause instanceof Error ? cause.message : String(cause)),
      });
      // It can be temporary, or the whole service can have moved, so it does not say that a record is gone.
      return key !== undefined && isRedirect(response)
        ? yield* Effect.fail(toError(collection, 'the service redirected, which a request with a key does not follow'))
        : { request, response };
    });
  const read = (
    collection: string,
    { request, response }: Exchange,
  ): Effect.Effect<ServiceProfile.HttpRecords, ReadError> =>
    profile.response(response, request).pipe(
      Effect.mapError(({ message }) => toError(collection, message)),
      Effect.flatMap((answer) => (answer === 'limited' ? Effect.fail(new LimitedError()) : Effect.succeed(answer))),
    );

  const sendPlan = (plan: ServiceProfile.HttpPlan) =>
    Effect.gen(function* () {
      const built = yield* build(plan.collection, () => profile.request(baseUrl, plan, key));
      return yield* send(plan.collection, yield* Effect.fromResult(built));
    });

  return {
    isSpent: () => sent >= Limits.MAX_REQUESTS,
    list: (plan) => sendPlan(plan).pipe(Effect.flatMap((exchange) => read(plan.collection, exchange))),
    probe: (plan) =>
      Effect.gen(function* () {
        const exchange = yield* sendPlan(plan);
        const { request, response } = exchange;
        if (response.status !== 400 && response.status !== 404) {
          yield* read(plan.collection, exchange);
          return undefined;
        }
        return yield* profile.response(response, request).pipe(
          Effect.as(undefined),
          Effect.catchTag('SourceError', ({ message }) => Effect.succeed(redact(message, key, profile.keyName))),
        );
      }),
    one: (collection, id, select) =>
      Effect.gen(function* () {
        const request = yield* build(collection, () => profile.requestOne(baseUrl, collection, id, select, key));
        const exchange = yield* send(collection, request);
        return exchange.response.status === 404 ? { records: [] } : yield* read(collection, exchange);
      }),
  };
};

/** The hosts that a request reaches without leaving this machine. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether nobody on the way can read a request to this address. */
const isPrivate = ({ protocol, hostname }: URL): boolean =>
  protocol === 'https:' || (protocol === 'http:' && LOOPBACK_HOSTS.has(hostname));

/** Whether a response is a redirect that was not followed, of which a browser hides the status. */
const isRedirect = ({ type, status }: Response): boolean =>
  type === 'opaqueredirect' || (status >= 300 && status < 400);

/** `text` without `key`, however it is encoded, and without the query of any URL. */
const redact = (text: string, key: string | undefined, keyName: string): string => {
  const withoutKey = key ? text.replace(spellingsOf(key), '***') : text;
  return (
    withoutKey
      // A service can quote a part of the key.
      .replace(new RegExp(`(${escapePattern(keyName)}=)[^&\\s"']*`, 'gi'), '$1***')
      .replace(/\?\S*/g, '')
  );
};

/**
 * Matches `key` with each character as it is or percent-encoded, as encoders differ in which ones they encode.
 * A text can be encoded again, which makes each `%` a `%25`.
 */
const spellingsOf = (key: string): RegExp => {
  const encoder = new TextEncoder();
  const spell = (character: string): string => {
    const encoded = Array.from(encoder.encode(character), (byte) => {
      const digits = byte.toString(16).padStart(2, '0');
      return `%(?:25)*${digits.replace(/[a-f]/g, (digit) => `[${digit}${digit.toUpperCase()}]`)}`;
    }).join('');
    return `${escapePattern(character)}|${encoded}`;
  };
  // A form writes a space as `+`, which can then be encoded as one.
  const characters = Array.from(key, (character) =>
    character === ' ' ? `(?:${spell(' ')}|${spell('+')})` : `(?:${spell(character)})`,
  );
  return new RegExp(characters.join(''), 'g');
};

const escapePattern = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

const withoutUrls = (text: string): string => text.replace(/\bhttps?:\/\/\S*/gi, '(URL)');
