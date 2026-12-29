//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';

import * as SourceAdapter from '../SourceAdapter.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

const KEY_NAME = 'api_key';

/** Characters OpenAlex's filter syntax gives a meaning to and offers no escape for. */
const RESERVED = /[,|!:]/;

/** OpenAlex reads a `+` between two values as "and", outside of a search. */
const CONJUNCTION = /\+/;

/** A leading `<` or `>` turns a value into a comparison. */
const COMPARISON = /^[<>]/;

/** What the body of a 403 names when the refusal passes with time, unlike one for a key or a plan. */
const LIMIT = /budget|credit|quota|rate[ _-]?limit/i;

/** The refusal of an unknown name, which lists the names OpenAlex has instead. */
const UNKNOWN_NAME =
  /is not a valid (select )?field\. Valid fields (?:for select are|are underscore or hyphenated versions of): (.*)$/s;

/** The body of a refused request; `message` says what the service does not take. */
const ErrorBody = Schema.Struct({ message: Schema.String });

const decodeError = Schema.decodeUnknownEffect(Schema.fromJsonString(ErrorBody));

const ListBody = Schema.Struct({
  meta: Schema.Struct({
    count: Schema.optional(Schema.Number),
    next_cursor: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  results: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
});

const isListBody = Schema.is(ListBody);

/** The body of a record's own address, which is the record itself. */
const RecordBody = Schema.StructWithRest(Schema.Struct({ id: Schema.String }), [
  Schema.Record(Schema.String, Schema.Unknown),
]);

const decodeBody = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Union([ListBody, RecordBody])));

const unsupported = (message: string) => Result.fail(new SourceAdapter.UnsupportedQueryError({ message }));

/** Text is compared whole, and OpenAlex takes a space in it only between quotes. */
const spellOperand = (value: ServiceProfile.Scalar): string => (typeof value === 'string' ? `"${value}"` : `${value}`);

const spellFilter = ({
  param,
  op,
  values,
  integer,
}: ServiceProfile.HttpFilter): Result.Result<string, SourceAdapter.UnsupportedQueryError> => {
  if (values.length === 0 || (op !== 'in' && values.length > 1)) {
    return unsupported(`Filter ${op} on ${param} cannot hold ${values.length} values`);
  }
  if (values.some((value) => RESERVED.test(String(value)))) {
    return unsupported(`Filter on ${param} holds a value with one of , | ! :`);
  }
  if (op !== 'search' && op !== 'prefix' && values.some((value) => CONJUNCTION.test(String(value)))) {
    return unsupported(`Filter ${op} on ${param} holds a value with a +`);
  }
  if (values.some((value) => typeof value === 'string' && COMPARISON.test(value))) {
    return unsupported(`Filter on ${param} holds a value that starts with < or >`);
  }
  // Whether OpenAlex reads one as an escape is not known.
  if (values.some((value) => typeof value === 'string' && value.includes('\\'))) {
    return unsupported(`Filter on ${param} holds a value with a backslash`);
  }
  const isEquality = op === 'eq' || op === 'neq' || op === 'in';
  if (isEquality && values.some((value) => typeof value === 'string' && value.includes('"'))) {
    return unsupported(`Filter ${op} on ${param} holds a value with a "`);
  }

  const [value] = values;
  switch (op) {
    case 'search':
      return Result.succeed(`${param}:${value}`);
    case 'prefix':
      return Result.succeed(`${param}:${spellPrefixes(String(value))}`);
    case 'eq':
    case 'in':
      return Result.succeed(`${param}:${values.map(spellOperand).join('|')}`);
    case 'neq':
      return Result.succeed(`${param}:!${spellOperand(value)}`);
    case 'gt':
      return Result.succeed(`${param}:>${value}`);
    case 'lt':
      return Result.succeed(`${param}:<${value}`);
    case 'gte':
    case 'lte':
      // OpenAlex has exclusive bounds only, which shift to inclusive ones for integers alone.
      if (!integer || typeof value !== 'number' || !Number.isSafeInteger(value)) {
        return unsupported(`Filter ${op} on ${param} needs an integer field and an integer`);
      }
      return Result.succeed(op === 'gte' ? `${param}:>${value - 1}` : `${param}:<${value + 1}`);
  }
};

const toRequest = (url: URL, key: string | undefined): Request => {
  if (key !== undefined) {
    url.searchParams.set(KEY_NAME, key);
  }
  // OpenAlex's syntax characters stay readable; `<` and `>` cannot, as the URL standard always encodes them.
  url.search = url.search.replace(/%(3A|2C|7C|21|2A)/g, (encoded) => decodeURIComponent(encoded));
  return new Request(url);
};

/** The fewest characters OpenAlex takes before a wildcard. */
const MIN_PREFIX = 3;

/** Each word with the wildcard that finds the words it starts; a shorter word is looked for whole. */
const spellPrefixes = (text: string): string =>
  text
    .replace(/[*?]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    // OpenAlex splits a word at a hyphen or a slash, and counts the characters of its last part.
    .map((word) => ((word.split(/[-/]/).pop() ?? word).length < MIN_PREFIX ? word : `${word}*`))
    .join(' ');

const collectionUrl = (baseUrl: string, path: string): URL => new URL(`${baseUrl.replace(/\/$/, '')}/${path}`);

const request: ServiceProfile.ServiceProfile['request'] = (baseUrl, plan, key) =>
  Result.gen(function* () {
    const filters: string[] = [];
    for (const filter of plan.filters) {
      filters.push(yield* spellFilter(filter));
    }

    const url = collectionUrl(baseUrl, plan.collection);
    const params = url.searchParams;
    if (filters.length > 0) {
      params.set('filter', filters.join(','));
    }
    if (plan.order.length > 0) {
      params.set('sort', plan.order.map(({ param, direction }) => `${param}:${direction}`).join(','));
    }
    if (plan.select.length > 0) {
      params.set('select', plan.select.join(','));
    }
    params.set('per-page', String(plan.pageSize));
    if (plan.page.kind === 'number') {
      params.set('page', String(plan.page.page));
    } else {
      params.set('cursor', plan.page.kind === 'cursor' ? plan.page.cursor : '*');
    }
    return toRequest(url, key);
  });

const requestOne: ServiceProfile.ServiceProfile['requestOne'] = (baseUrl, collection, id, select, key) => {
  const url = collectionUrl(baseUrl, `${collection}/${encodeURIComponent(id)}`);
  if (select.length > 0) {
    // `response` tells a record by its id.
    url.searchParams.set('select', [...new Set(['id', ...select])].join(','));
  }
  return toRequest(url, key);
};

const response: ServiceProfile.ServiceProfile['response'] = (response) =>
  Effect.gen(function* () {
    const { status } = response;
    if (status === 429) {
      return 'limited';
    }

    const toError = (message: string, cause?: unknown) =>
      new SourceAdapter.SourceError({ mount: '', message: `OpenAlex answered ${status}${message}`, cause });
    const text = Effect.tryPromise(() => response.text());
    if (status === 403) {
      const reason = yield* text.pipe(Effect.mapError((cause) => toError(' with an unreadable body', cause)));
      return LIMIT.test(reason) ? 'limited' : yield* Effect.fail(toError(''));
    }
    if (status === 401) {
      // OpenAlex serves the first page without a key, so a reader may never have needed one before.
      return yield* Effect.fail(toError(': a valid API key is needed to page past the first page'));
    }
    if (status === 400) {
      const reason = yield* text.pipe(
        Effect.flatMap(decodeError),
        Effect.map(({ message }) => `: ${message}`),
        Effect.orElseSucceed(() => ''),
      );
      return yield* Effect.fail(toError(reason));
    }
    if (!response.ok) {
      return yield* Effect.fail(toError(''));
    }

    const body = yield* text.pipe(
      Effect.flatMap(decodeBody),
      Effect.mapError((cause) => toError(' with an unreadable body', cause)),
    );
    if (!isListBody(body)) {
      return { records: [body] };
    }

    const { count, next_cursor: cursor } = body.meta;
    return {
      records: body.results,
      ...(cursor == null ? {} : { cursor }),
      ...(count === undefined ? {} : { total: count }),
    };
  });

const validNames: ServiceProfile.ServiceProfile['validNames'] = (refusal) => {
  const [, select, list] = UNKNOWN_NAME.exec(refusal) ?? [];
  return list === undefined
    ? undefined
    : { of: select === undefined ? 'filter' : 'select', names: list.match(/[\w-]+(?:\.[\w-]+)*/g) ?? [] };
};

/** OpenAlex (https://docs.openalex.org), whose lists are filtered, sorted and paged by query parameters. */
export const profile: ServiceProfile.ServiceProfile = {
  name: 'openalex',
  keyParam: 'openalex',
  keyName: KEY_NAME,
  maxPageSize: 200,
  maxKeys: 100,
  maxOffset: 10_000,
  request,
  requestOne,
  response,
  validNames,
};
