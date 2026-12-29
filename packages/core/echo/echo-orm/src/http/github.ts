//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';

import * as SourceAdapter from '../SourceAdapter.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

/** The filter that stands for the key of a record, which each collection spells its own way. */
export const KEY_PARAM = 'key';

/** The most results GitHub gives for one search, however many match. */
export const MAX_SEARCH_RESULTS = 1_000;

const MAX_PAGE_SIZE = 100;

const ACCEPT = 'application/vnd.github+json';

const API_VERSION = '2022-11-28';

/** What a qualifier compares: `text` takes one value, `number` and `date` a bound too, `flag` true or false. */
type Kind = 'text' | 'number' | 'date' | 'flag';

type Collection = {
  /** The search endpoint below `/search/`. */
  search: 'repositories' | 'issues' | 'users';
  /** The qualifiers every search of the collection holds, which tell it from another in the same endpoint. */
  fixed: readonly string[];
  qualifiers: Readonly<Record<string, Kind>>;
  /** The values of `sort` the search takes. */
  sorts: ReadonlySet<string>;
  /** The qualifier that takes a key; absent where GitHub has none. */
  key?: string;
  /** What a query with no filter reads: the account's own records, as GitHub has no useful list of them all. */
  own: { path: string; sorts: ReadonlySet<string> } | { qualifier: string };
  /** The address of the record with a key; undefined for a key no record has. */
  one: (key: string) => string | undefined;
};

const NAME = '[A-Za-z0-9_.-]+';

/** A path of names, none of which is `.` or `..`, which would address something else. */
const isPath = (key: string, pattern: RegExp): boolean =>
  pattern.test(key) && key.split('/').every((segment) => segment !== '.' && segment !== '..');

const LOGIN = new RegExp(`^${NAME}$`);
const REPOSITORY = new RegExp(`^${NAME}/${NAME}$`);
const ISSUE = new RegExp(`^(${NAME}/${NAME})/issues/([1-9][0-9]*)$`);

const ISSUE_QUALIFIERS: Record<string, Kind> = {
  repo: 'text',
  user: 'text',
  org: 'text',
  author: 'text',
  assignee: 'text',
  state: 'text',
  label: 'text',
  language: 'text',
  comments: 'number',
  created: 'date',
  updated: 'date',
};

const ISSUE_SORTS: ReadonlySet<string> = new Set(['created', 'updated', 'comments']);

const ACCOUNT_QUALIFIERS: Record<string, Kind> = {
  location: 'text',
  language: 'text',
  followers: 'number',
  repos: 'number',
  created: 'date',
};

const ACCOUNT_SORTS: ReadonlySet<string> = new Set(['followers', 'repositories', 'joined']);

const NO_SORTS: ReadonlySet<string> = new Set();

const issuePath = (kind: 'issues' | 'pulls') => (key: string) => {
  const [, repository, number] = (isPath(key, ISSUE) ? ISSUE.exec(key) : undefined) ?? [];
  return repository === undefined ? undefined : `repos/${repository}/${kind}/${number}`;
};

const COLLECTIONS: Readonly<Record<string, Collection>> = {
  repositories: {
    search: 'repositories',
    // A search leaves out forks unless it is told to keep them, and a list keeps them.
    fixed: ['fork:true'],
    qualifiers: {
      user: 'text',
      org: 'text',
      language: 'text',
      topic: 'text',
      license: 'text',
      stars: 'number',
      forks: 'number',
      created: 'date',
      pushed: 'date',
      archived: 'flag',
    },
    sorts: new Set(['stars', 'forks', 'updated']),
    key: 'repo',
    own: { path: 'user/repos', sorts: new Set(['updated']) },
    one: (key) => (isPath(key, REPOSITORY) ? `repos/${key}` : undefined),
  },
  issues: {
    search: 'issues',
    fixed: ['is:issue'],
    qualifiers: ISSUE_QUALIFIERS,
    sorts: ISSUE_SORTS,
    own: { qualifier: 'involves:@me' },
    one: issuePath('issues'),
  },
  pulls: {
    search: 'issues',
    fixed: ['is:pr'],
    qualifiers: ISSUE_QUALIFIERS,
    sorts: ISSUE_SORTS,
    own: { qualifier: 'involves:@me' },
    one: issuePath('pulls'),
  },
  users: {
    search: 'users',
    fixed: ['type:user'],
    qualifiers: ACCOUNT_QUALIFIERS,
    sorts: ACCOUNT_SORTS,
    key: 'user',
    own: { path: 'user/following', sorts: NO_SORTS },
    one: (key) => (isPath(key, LOGIN) ? `users/${key}` : undefined),
  },
  orgs: {
    search: 'users',
    fixed: ['type:org'],
    qualifiers: ACCOUNT_QUALIFIERS,
    sorts: ACCOUNT_SORTS,
    key: 'org',
    own: { path: 'user/orgs', sorts: NO_SORTS },
    one: (key) => (isPath(key, LOGIN) ? `orgs/${key}` : undefined),
  },
};

const unsupported = (message: string) => Result.fail(new SourceAdapter.UnsupportedQueryError({ message }));

const findCollection = (name: string): Result.Result<Collection, SourceAdapter.UnsupportedQueryError> =>
  Object.hasOwn(COLLECTIONS, name)
    ? Result.succeed(COLLECTIONS[name])
    : unsupported(`GitHub has no collection ${name}`);

/** A value GitHub reads as it stands; any other goes between quotes. */
const PLAIN = /^[A-Za-z0-9_.@/+#-]+$/;

/** A date, or a date and a time, as GitHub compares them. */
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/;

const COMPARISONS = { gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

const spellText = (param: string, value: string): Result.Result<string, SourceAdapter.UnsupportedQueryError> => {
  // GitHub has no escape for either.
  if (value === '' || /["\\]/.test(value)) {
    return unsupported(`Filter on ${param} holds a value that is empty or has a " or a backslash`);
  }
  return Result.succeed(PLAIN.test(value) && !value.startsWith('-') ? value : `"${value}"`);
};

/** The qualifiers GitHub joins by "or" when a search repeats them; any other it joins by "and". */
const UNION: ReadonlySet<string> = new Set(['repo', 'user', 'org']);

/** The most values of one such qualifier in a search, which keeps its address well under what GitHub reads. */
const MAX_UNION = 20;

const spellQualifier = (
  name: string,
  kind: Kind,
  { param, op, values }: ServiceProfile.HttpFilter,
): Result.Result<string, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const [value, ...others] = values;
    if (value === undefined) {
      return yield* unsupported(`Filter ${op} on ${param} holds no value`);
    }
    if (others.length > 0) {
      if ((op !== 'eq' && op !== 'in') || !UNION.has(name)) {
        return yield* unsupported(`Filter ${op} on ${param} cannot hold ${values.length} values`);
      }
      const each: string[] = [];
      for (const one of values) {
        each.push(yield* spellQualifier(name, kind, { param, op, values: [one] }));
      }
      return each.join(' ');
    }
    if (op === 'search' || op === 'prefix') {
      return yield* unsupported(`Filter ${op} on ${param} is not a comparison`);
    }
    const fits =
      (kind === 'text' && typeof value === 'string') ||
      (kind === 'number' && typeof value === 'number' && Number.isFinite(value)) ||
      (kind === 'date' && typeof value === 'string' && DATE.test(value)) ||
      (kind === 'flag' && typeof value === 'boolean');
    if (!fits) {
      return yield* unsupported(`Filter on ${param} needs a ${kind}`);
    }
    // A date is spelled bare: its pattern holds nothing to quote, and a quoted bound is not a comparison.
    const spelled = typeof value === 'string' && kind !== 'date' ? yield* spellText(param, value) : String(value);
    switch (op) {
      case 'eq':
      case 'in':
        return `${name}:${spelled}`;
      case 'neq':
        return `-${name}:${spelled}`;
      default:
        return kind === 'number' || kind === 'date'
          ? `${name}:${COMPARISONS[op]}${spelled}`
          : yield* unsupported(`Filter ${op} on ${param} needs a number or a date`);
    }
  });

/** The words of a text, each between quotes where GitHub would read it as a qualifier, an operator or an exclusion. */
const spellWords = (text: string): string[] =>
  text
    .replace(/["\\]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (/^[\p{L}\p{N}_.]+$/u.test(word) && !/^(AND|OR|NOT)$/.test(word) ? word : `"${word}"`));

/** A page and its size; a cursor holds both, as a page number means nothing at another size. */
type PageOf = { page: number; size: number };

const CURSOR = /^([1-9]\d*)\.([1-9]\d*)$/;

const pageOf = ({
  page,
  pageSize,
}: ServiceProfile.HttpPlan): Result.Result<PageOf, SourceAdapter.UnsupportedQueryError> => {
  const size = Math.max(1, Math.min(pageSize, MAX_PAGE_SIZE));
  switch (page.kind) {
    case 'first':
      return Result.succeed({ page: 1, size });
    case 'number':
      return Result.succeed({ page: page.page, size });
    case 'cursor': {
      const [, number, cursorSize] = CURSOR.exec(page.cursor) ?? [];
      return number === undefined || Number(cursorSize) > MAX_PAGE_SIZE
        ? unsupported('Position does not fit the query')
        : Result.succeed({ page: Number(number), size: Number(cursorSize) });
    }
  }
};

const toRequest = (url: URL, key: string | undefined): Request =>
  new Request(url, {
    headers: {
      'Accept': ACCEPT,
      'X-GitHub-Api-Version': API_VERSION,
      // In a header, so that no address holds it.
      ...(key !== undefined && { Authorization: `Bearer ${key}` }),
    },
  });

const addressOf = (baseUrl: string, path: string): URL => new URL(`${baseUrl.replace(/\/$/, '')}/${path}`);

/**
 * The list that answers a plan with no search; undefined when only a search answers it. A filter is always a search:
 * the list of another account's repositories leaves out the private ones the token can read.
 */
const listOf = (collection: Collection, { filters, order }: ServiceProfile.HttpPlan): { path: string } | undefined =>
  filters.length === 0 &&
  'path' in collection.own &&
  order.every(({ param }) => 'sorts' in collection.own && collection.own.sorts.has(param))
    ? { path: collection.own.path }
    : undefined;

const request: ServiceProfile.ServiceProfile['request'] = (baseUrl, plan, key) =>
  Result.gen(function* () {
    const collection = yield* findCollection(plan.collection);
    const { page, size } = yield* pageOf(plan);
    const [order, ...ties] = plan.order;
    if (ties.length > 0) {
      return yield* unsupported('GitHub orders by one field');
    }

    const list = listOf(collection, plan);
    const url = addressOf(baseUrl, list ? list.path : `search/${collection.search}`);
    const params = url.searchParams;
    if (list) {
      if (order) {
        params.set('sort', order.param);
        params.set('direction', order.direction);
      }
    } else {
      const words: string[] = [];
      const targets = new Set<string>();
      const qualifiers: string[] = [];
      for (const filter of plan.filters) {
        if (filter.op === 'search') {
          words.push(...spellWords(String(filter.values[0] ?? '')));
          targets.add(filter.param);
          continue;
        }
        const isKey = filter.param === KEY_PARAM;
        const name = isKey ? collection.key : filter.param;
        const kind = isKey
          ? 'text'
          : Object.hasOwn(collection.qualifiers, filter.param)
            ? collection.qualifiers[filter.param]
            : undefined;
        if (name === undefined || kind === undefined) {
          return yield* unsupported(`GitHub has no filter ${filter.param} for ${plan.collection}`);
        }
        qualifiers.push(yield* spellQualifier(name, kind, filter));
      }
      if (targets.size > 0 && words.length === 0) {
        return yield* unsupported('Search holds no word');
      }
      if (order && !collection.sorts.has(order.param)) {
        return yield* unsupported(`GitHub does not sort ${plan.collection} by ${order.param}`);
      }
      const own = plan.filters.length === 0 && 'qualifier' in collection.own ? [collection.own.qualifier] : [];
      const scope = targets.size > 0 ? [`in:${[...targets].join(',')}`] : [];
      params.set('q', [...words, ...scope, ...collection.fixed, ...own, ...qualifiers].join(' '));
      if (order) {
        params.set('sort', order.param);
        params.set('order', order.direction);
      }
    }
    params.set('per_page', String(size));
    params.set('page', String(page));
    return toRequest(url, key);
  });

const requestOne: ServiceProfile.ServiceProfile['requestOne'] = (baseUrl, name, id, _select, key) => {
  const path = Object.hasOwn(COLLECTIONS, name) ? COLLECTIONS[name].one(id) : undefined;
  if (path === undefined) {
    throw new Error(`GitHub has no record of ${name} with this key`);
  }
  return toRequest(addressOf(baseUrl, path), key);
};

type Json = Record<string, unknown>;

const SearchBody = Schema.Struct({
  total_count: Schema.Number,
  incomplete_results: Schema.optional(Schema.Boolean),
  items: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
});

const isSearchBody = Schema.is(SearchBody);

const isRecords = Schema.is(Schema.Array(Schema.Record(Schema.String, Schema.Unknown)));

/** A refusal; one for a search that is not valid says why in `errors`, under a `message` that names no cause. */
const ErrorBody = Schema.Struct({
  message: Schema.String,
  errors: Schema.optional(Schema.Array(Schema.Unknown)),
});

const hasMessage = Schema.is(Schema.Struct({ message: Schema.String }));

const decodeError = Schema.decodeUnknownEffect(Schema.fromJsonString(ErrorBody));

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** What a refusal says when it passes with time. */
const RATE_LIMIT = /rate limit/i;

/** What a search says past its last result. */
const PAST_CAP = /first 1000 search results/i;

/** What a search says of an account or a repository it cannot see, which then has no record. */
const UNSEEN = /cannot be searched/i;

/** The lists of the account's own records, which are a part of those that match. */
const OWN_LIST = /\/user\/(repos|orgs|following)$/;

const REPOSITORY_URL = /\/repos\/([^/]+)\/([^/]+)$/;

const textAt = (record: unknown, ...path: string[]): string | undefined => {
  const value = path.reduce<unknown>((node, key) => (Predicate.isObject(node) ? node[key] : undefined), record);
  return typeof value === 'string' ? value : undefined;
};

/**
 * A record with what the mapping of an issue reads and GitHub spells otherwise: the owner and the name of its
 * repository, and the names of its labels. A pull request read at its own address takes the shape a search gives it.
 */
const normalize = (record: Json): Json => {
  const issueUrl = textAt(record, 'issue_url');
  const base = textAt(record, 'base', 'repo', 'url');
  const issue =
    issueUrl !== undefined && base !== undefined ? { ...record, url: issueUrl, repository_url: base } : record;
  const [, owner, name] = REPOSITORY_URL.exec(textAt(issue, 'repository_url') ?? '') ?? [];
  if (owner === undefined) {
    return record;
  }
  const { labels } = issue;
  return {
    ...issue,
    repository_owner: owner,
    repository_name: name,
    label_names: Array.isArray(labels) ? labels.flatMap((label) => textAt(label, 'name') ?? []) : [],
  };
};

/** Whether a record read at an address is of another collection than the address names. */
const isOther = (pathname: string, record: Json): boolean =>
  // An organization answers at the address of a user, and a pull request at that of an issue.
  (/\/users\/[^/]+$/.test(pathname) && record.type === 'Organization') ||
  (/\/issues\/\d+$/.test(pathname) && record.pull_request != null);

/** The page after this one, as the `Link` header names it. */
const nextPage = (response: Response): number | undefined => {
  const [, next] = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get('link') ?? '') ?? [];
  const page = next === undefined || !URL.canParse(next) ? null : new URL(next).searchParams.get('page');
  return page !== null && /^[1-9]\d*$/.test(page) ? Number(page) : undefined;
};

const response: ServiceProfile.ServiceProfile['response'] = (response, request) =>
  Effect.gen(function* () {
    const { status, headers } = response;
    const toError = (message: string, cause?: unknown) =>
      new SourceAdapter.SourceError({ mount: '', message: `GitHub answered ${status}${message}`, cause });
    const text = Effect.tryPromise(() => response.text());
    const reason = text.pipe(
      Effect.flatMap(decodeError),
      Effect.map(({ message, errors = [] }) =>
        [message, ...errors.flatMap((error) => (hasMessage(error) ? [error.message] : []))].join(' '),
      ),
      Effect.orElseSucceed(() => ''),
    );

    if (status === 429 || status === 403) {
      const isLimited =
        status === 429 ||
        headers.get('x-ratelimit-remaining') === '0' ||
        headers.has('retry-after') ||
        RATE_LIMIT.test(yield* reason);
      return isLimited ? 'limited' : yield* Effect.fail(toError(''));
    }
    if (status === 401) {
      return yield* Effect.fail(toError(': the token is refused'));
    }
    if (status === 422) {
      const message = yield* reason;
      if (PAST_CAP.test(message)) {
        return { records: [], cut: true };
      }
      return UNSEEN.test(message) ? { records: [] } : yield* Effect.fail(toError(message && `: ${message}`));
    }
    if (status === 404) {
      // The list of an account that is gone.
      return { records: [] };
    }
    if (!response.ok) {
      return yield* Effect.fail(toError(''));
    }

    const body = yield* text.pipe(
      Effect.flatMap(decodeJson),
      Effect.mapError((cause) => toError(' with an unreadable body', cause)),
    );
    const { pathname, searchParams } = new URL(request.url);
    const size = Number(searchParams.get('per_page') ?? MAX_PAGE_SIZE);
    const next = nextPage(response);
    const cursor = next === undefined ? undefined : `${next}.${size}`;

    if (isSearchBody(body)) {
      const page = Number(searchParams.get('page') ?? 1);
      // A page that starts below the cap and ends above it is refused whole.
      const reaches = next !== undefined && next * size <= MAX_SEARCH_RESULTS;
      const isOwn = (searchParams.get('q') ?? '').split(' ').includes('involves:@me');
      const cut = body.incomplete_results === true || (!reaches && (isOwn || body.total_count > page * size));
      return {
        records: body.items.map(normalize),
        total: body.total_count,
        ...(reaches && cursor !== undefined && { cursor }),
        ...(cut && { cut }),
      };
    }
    if (isRecords(body)) {
      return {
        records: body.map(normalize),
        ...(cursor !== undefined && { cursor }),
        ...(cursor === undefined && OWN_LIST.test(pathname) && { cut: true }),
      };
    }
    if (!Predicate.isObject(body)) {
      return yield* Effect.fail(toError(' with an unreadable body'));
    }
    return { records: isOther(pathname, body) ? [] : [normalize(body)] };
  });

/**
 * GitHub (https://docs.github.com/rest): a query with a filter or a text is a search, whose qualifiers are joined in
 * one `q`, and one with none is a list of the account's own. The token goes in a header.
 */
export const profile: ServiceProfile.ServiceProfile = {
  name: 'github',
  keyParam: KEY_PARAM,
  keyName: 'access_token',
  maxPageSize: MAX_PAGE_SIZE,
  // GitHub joins the values of few qualifiers by "or", so each value of another is a request of its own.
  maxKeys: 1,
  maxValues: (_collection, param) => (UNION.has(param) ? MAX_UNION : undefined),
  maxOffset: MAX_SEARCH_RESULTS,
  inclusiveBounds: true,
  request,
  requestOne,
  response,
  // A search reads a name it does not know as a word, and refuses nothing.
  validNames: () => undefined,
};
