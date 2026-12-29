//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { DXN, Ref, Type } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';

/** The records of each collection; `issues` counts issues and pull requests together. */
export type GitHubSize = { orgs: number; users: number; repositories: number; issues: number };

/** What sets one service apart from another over the same records. */
export type GitHubServiceOptions = {
  /** The token every request must carry; with none, any request is answered. */
  token?: string;
  /** The searches answered before the search rate limit refuses the next. */
  searchLimit?: number;
  /** The most results of one search, which is 1,000 on the live service. */
  maxResults?: number;
};

/** A GitHub in the test's process, as strict as the live one about what it is asked, and stricter about qualifiers. */
export type GitHubService = {
  fetch: (request: Request) => Promise<Response>;
  /** Every request received, refused ones too, as its path and query. */
  requests: string[];
  /** The `Authorization` header of each request, in the order of `requests`. */
  authorizations: (string | null)[];
  /** Answers with this status once `after` more requests are served; `undefined` ends the refusal. */
  refuse(status: number | undefined, after?: number): void;
  /** Every search answers as one that timed out. */
  setIncomplete(incomplete: boolean): void;
};

export const GITHUB_API = 'https://api.github.com';

/** A repository; its owner may be an organization of the same service. */
export class Repository extends Type.makeObject<Repository>(DXN.make('com.example.type.repository', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    owner: Schema.String,
    description: Schema.String.pipe(Schema.optional),
    language: Schema.String.pipe(Schema.optional),
    stars: Schema.Number,
    archived: Schema.Boolean.pipe(Schema.optional),
    updatedAt: Schema.String.pipe(Schema.optional),
    organization: Ref.Ref(Organization.Organization).pipe(Schema.optional),
  }),
) {}

const ticketFields = {
  owner: Schema.String,
  repo: Schema.String,
  number: Schema.Number,
  title: Schema.String,
  state: Schema.Literals(['open', 'closed']),
  author: Schema.String.pipe(Schema.optional),
  comments: Schema.Number.pipe(Schema.optional),
  createdAt: Schema.String.pipe(Schema.optional),
  labels: Schema.Array(Schema.String).pipe(Schema.optional),
  body: Schema.String.pipe(Schema.optional),
  repository: Ref.Ref(Repository).pipe(Schema.optional),
};

/** An issue of a repository. */
export class Ticket extends Type.makeObject<Ticket>(DXN.make('com.example.type.ticket', '0.1.0'))(
  Schema.Struct(ticketFields),
) {}

/** A pull request, which a search gives in the shape of an issue. */
export class Change extends Type.makeObject<Change>(DXN.make('com.example.type.change', '0.1.0'))(
  Schema.Struct({
    ...ticketFields,
    /** Read at the pull request's own address alone. */
    additions: Schema.Number.pipe(Schema.optional),
    baseBranch: Schema.String.pipe(Schema.optional),
  }),
) {}

/** From an issue or a pull request to the account that opened it. */
export class OpenedBy extends Type.makeRelation<OpenedBy>(DXN.make('com.example.relation.openedBy', '0.1.0'))({
  source: Ticket,
  target: Person.Person,
})(Schema.Struct({})) {}

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
  writable: false,
});

const REPOS = `${GITHUB_API}/repos/`;

const ticketMapping = (type: Type.AnyEntity, table: string): Mount.TypeMapping => ({
  ...mappedType(type),
  table,
  // A pull request has the address of an issue too, which is the one a search gives.
  id: { kind: 'hash', columns: ['url'], strip: REPOS },
  fields: [
    { kind: 'column', field: 'owner', column: 'repository_owner' },
    { kind: 'column', field: 'repo', column: 'repository_name' },
    { kind: 'column', field: 'number', column: 'number', codec: 'number' },
    { kind: 'column', field: 'title', column: 'title', search: 'title' },
    { kind: 'column', field: 'state', column: 'state', filter: 'state' },
    { kind: 'column', field: 'author', column: 'user.login', filter: 'author' },
    { kind: 'column', field: 'comments', column: 'comments', codec: 'number', filter: 'comments', sort: 'comments' },
    {
      kind: 'column',
      field: 'createdAt',
      column: 'created_at',
      codec: 'iso-date',
      filter: 'created',
      sort: 'created',
    },
    { kind: 'column', field: 'labels', column: 'label_names', codec: 'json' },
    { kind: 'column', field: 'body', column: 'body' },
    {
      kind: 'ref',
      field: 'repository',
      columns: ['repository_url'],
      target: Type.getTypename(Repository),
      filter: 'repo',
    },
  ],
});

/** The mapping of the service that {@link makeGitHubService} makes. */
export const gitHubMount: Mount.Mount = {
  name: 'github',
  source: 'github',
  tag: 4,
  types: [
    {
      ...mappedType(Organization.Organization),
      table: 'orgs',
      id: { kind: 'hash', columns: ['login'] },
      fields: [
        { kind: 'column', field: 'name', column: 'login', search: 'login' },
        { kind: 'column', field: 'description', column: 'description', detail: true },
      ],
    },
    {
      ...mappedType(Person.Person),
      table: 'users',
      id: { kind: 'hash', columns: ['login'] },
      fields: [
        { kind: 'column', field: 'nickname', column: 'login', search: 'login' },
        // A search gives the login alone.
        { kind: 'column', field: 'fullName', column: 'name', detail: true },
      ],
    },
    {
      ...mappedType(Repository),
      table: 'repositories',
      id: { kind: 'hash', columns: ['url'], strip: REPOS },
      fields: [
        { kind: 'column', field: 'name', column: 'name', search: 'name' },
        { kind: 'column', field: 'owner', column: 'owner.login', filter: 'user' },
        { kind: 'column', field: 'description', column: 'description' },
        { kind: 'column', field: 'language', column: 'language', filter: 'language' },
        {
          kind: 'column',
          field: 'stars',
          column: 'stargazers_count',
          codec: 'number',
          filter: 'stars',
          sort: 'stars',
        },
        { kind: 'column', field: 'archived', column: 'archived', codec: 'boolean', filter: 'archived' },
        { kind: 'column', field: 'updatedAt', column: 'updated_at', codec: 'iso-date', sort: 'updated' },
        {
          kind: 'ref',
          field: 'organization',
          columns: ['owner.login'],
          target: Type.getTypename(Organization.Organization),
          filter: 'user',
        },
      ],
    },
    {
      ...ticketMapping(Ticket, 'issues'),
      relations: [
        {
          typename: Type.getTypename(OpenedBy),
          version: Type.getVersion(OpenedBy),
          columns: ['user.login'],
          target: Type.getTypename(Person.Person),
          filter: 'author',
        },
      ],
    },
    {
      ...ticketMapping(Change, 'pulls'),
      fields: [
        ...ticketMapping(Change, 'pulls').fields,
        { kind: 'column', field: 'additions', column: 'additions', codec: 'number', detail: true },
        { kind: 'column', field: 'baseBranch', column: 'base.ref', detail: true },
      ],
    },
  ],
};

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 30;
const MAX_RESULTS = 1_000;
const MAX_QUERY_LENGTH = 256;

const LANGUAGES = ['TypeScript', 'Rust', 'Go', 'C++'];
const WORDS = ['graph', 'sync', 'editor', 'parser', 'server', 'cache', 'index', 'shell'];
const LABELS = ['bug', 'feature', 'good first issue'];

type Json = Record<string, unknown>;

type Account = { login: string; id: number; type: 'User' | 'Organization'; name: string; followers: number };

type Repo = {
  id: number;
  name: string;
  full_name: string;
  owner: Account;
  description: string;
  language: string;
  stargazers_count: number;
  forks_count: number;
  fork: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
};

type Issue = {
  id: number;
  number: number;
  repo: Repo;
  title: string;
  body: string;
  state: 'open' | 'closed';
  user: Account;
  labels: string[];
  comments: number;
  created_at: string;
  updated_at: string;
  isPull: boolean;
};

class RefusedError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers: Record<string, string> = {},
    /** What GitHub lists under `errors` for a search that is not valid. */
    readonly details: readonly string[] = [],
  ) {
    super(message);
  }
}

const invalid = (message = 'Validation Failed') => new RefusedError(422, message);

const day = (index: number): string => new Date(Date.UTC(2020, 0, 1 + index)).toISOString().replace('.000Z', 'Z');

const makeRecords = ({ orgs, users, repositories, issues }: GitHubSize) => {
  const organizations = Array.from({ length: orgs }, (_, index): Account => ({
    login: `org-${index}`,
    id: 1_000 + index,
    type: 'Organization',
    name: `Organization ${index}`,
    followers: (index * 13) % 50,
  }));
  const people = Array.from({ length: users }, (_, index): Account => ({
    login: `user-${index}`,
    id: 2_000 + index,
    type: 'User',
    name: `User ${index}`,
    followers: (index * 7) % 90,
  }));
  const repos = Array.from({ length: repositories }, (_, index): Repo => {
    // Every third repository is a person's own.
    const owner =
      index % 3 === 2 && people.length > 0
        ? people[index % people.length]
        : (organizations[index % Math.max(1, organizations.length)] ?? people[0]);
    const name = `${WORDS[index % WORDS.length]}-${index}`;
    return {
      id: 3_000 + index,
      name,
      full_name: `${owner.login}/${name}`,
      owner,
      description: `A ${WORDS[(index + 3) % WORDS.length]} for ${WORDS[(index + 5) % WORDS.length]} work`,
      language: LANGUAGES[index % LANGUAGES.length],
      stargazers_count: (index * 37) % 500,
      forks_count: (index * 11) % 40,
      fork: index % 7 === 6,
      archived: index % 10 === 9,
      created_at: day(index),
      updated_at: day(400 + ((index * 17) % 300)),
    };
  });
  const tickets = Array.from({ length: repos.length > 0 ? issues : 0 }, (_, index): Issue => {
    const repo = repos[index % repos.length];
    return {
      id: 10_000 + index,
      number: Math.floor(index / repos.length) + 1,
      repo,
      title: `${WORDS[index % WORDS.length]} ${index % 2 === 0 ? 'fails' : 'is slow'} ${index}`,
      body: `Steps for ${index}`,
      state: index % 3 === 0 ? 'closed' : 'open',
      user: people[index % Math.max(1, people.length)] ?? organizations[0],
      labels: [LABELS[index % LABELS.length]],
      comments: (index * 5) % 23,
      created_at: day(index),
      updated_at: day(index + 30),
      isPull: index % 4 === 3,
    };
  });
  return { organizations, people, repos, tickets };
};

type Records = ReturnType<typeof makeRecords>;

const accountJson = ({ login, id, type }: Account): Json => ({
  login,
  id,
  type,
  avatar_url: `https://avatars.example/${login}`,
  url: `${GITHUB_API}/users/${login}`,
  html_url: `https://github.com/${login}`,
});

const repoUrl = (repo: Repo): string => `${REPOS}${repo.full_name}`;

const repoJson = ({ owner, ...repo }: Repo): Json => ({
  ...repo,
  owner: accountJson(owner),
  url: `${REPOS}${repo.full_name}`,
  html_url: `https://github.com/${repo.full_name}`,
  default_branch: 'main',
});

const labelsJson = (labels: readonly string[]): Json[] => labels.map((name) => ({ name }));

const issueJson = ({ repo, user, labels, isPull, ...issue }: Issue): Json => ({
  ...issue,
  url: `${repoUrl(repo)}/issues/${issue.number}`,
  repository_url: repoUrl(repo),
  html_url: `https://github.com/${repo.full_name}/${isPull ? 'pull' : 'issues'}/${issue.number}`,
  user: accountJson(user),
  labels: labelsJson(labels),
  ...(isPull && { pull_request: { url: `${repoUrl(repo)}/pulls/${issue.number}`, merged_at: null } }),
});

const pullJson = ({ repo, user, labels, isPull: _, comments: __, ...pull }: Issue): Json => ({
  ...pull,
  url: `${repoUrl(repo)}/pulls/${pull.number}`,
  issue_url: `${repoUrl(repo)}/issues/${pull.number}`,
  html_url: `https://github.com/${repo.full_name}/pull/${pull.number}`,
  user: accountJson(user),
  labels: labelsJson(labels),
  additions: pull.number * 10,
  deletions: pull.number,
  head: { ref: `change-${pull.number}`, sha: `sha-${pull.id}` },
  base: { ref: 'main', repo: { url: repoUrl(repo), full_name: repo.full_name } },
});

/** One part of `q`: a word, or a qualifier, either of which a `-` excludes. */
type Term = { name?: string; value: string; excluded: boolean };

const parseQuery = (q: string): Term[] => {
  const parts = q.match(/-?(?:[A-Za-z]+:)?(?:"[^"]*"|\S+)/g) ?? [];
  return parts.map((part) => {
    const excluded = part.startsWith('-');
    const rest = excluded ? part.slice(1) : part;
    const [, name, value] = /^([A-Za-z]+):(.*)$/s.exec(rest.startsWith('"') ? '' : rest) ?? [];
    const text = value ?? rest;
    const isQuoted = text.startsWith('"');
    if (isQuoted !== text.endsWith('"') || (isQuoted && text.length < 2) || text === '') {
      throw invalid();
    }
    if (name === undefined && !isQuoted && /^(AND|OR|NOT)$/.test(text)) {
      throw invalid('Operators are not served');
    }
    return { ...(name !== undefined && { name }), value: isQuoted ? text.slice(1, -1) : text, excluded };
  });
};

/** Whether a number or a date passes a value such as `5`, `>5`, `<=5` or `1..5`. */
const compares = (actual: number | string, value: string, kind: 'number' | 'date'): boolean => {
  const read = (text: string): number | string => {
    if (
      kind === 'date' ? !/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/.test(text) : !/^-?\d+(\.\d+)?$/.test(text)
    ) {
      throw invalid();
    }
    return kind === 'date' ? text : Number(text);
  };
  // A date with no time stands for the start of its day.
  const shown = kind === 'date' && typeof actual === 'string' ? actual : actual;
  const [, low, high] = /^(.+)\.\.(.+)$/.exec(value) ?? [];
  if (low !== undefined) {
    return (low === '*' || shown >= read(low)) && (high === '*' || shown <= read(high));
  }
  const [, op = '', bound = ''] = /^(>=|<=|>|<)?(.*)$/.exec(value) ?? [];
  const limit = read(bound);
  switch (op) {
    case '>':
      return shown > limit;
    case '>=':
      return shown >= limit;
    case '<':
      return shown < limit;
    case '<=':
      return shown <= limit;
    default:
      return kind === 'date' && typeof shown === 'string' ? shown.startsWith(String(limit)) : shown === limit;
  }
};

const sameText = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

/** Whether a text holds `word` as a whole word, in any case. */
const holdsWord = (text: string, word: string): boolean =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}_.]+/u)
    .includes(word.toLowerCase());

type Matcher<Row> = (row: Row, value: string) => boolean;

/** What one search endpoint can be asked. */
type Index<Row> = {
  rows: readonly Row[];
  qualifiers: Readonly<Record<string, Matcher<Row>>>;
  /** The texts `in:` names; with no `in:`, the first two are searched. */
  texts: Readonly<Record<string, (row: Row) => string>>;
  sorts: Readonly<Record<string, (row: Row) => number | string>>;
  toJson: (row: Row) => Json;
  /** Refuses a query the endpoint does not take. */
  check?: (terms: readonly Term[]) => void;
  /** The rows a query matches with no term for them, which GitHub leaves out unless asked. */
  hidden?: (row: Row, terms: readonly Term[]) => boolean;
};

const unseen = () =>
  new RefusedError(422, 'Validation Failed', {}, [
    'The listed users and repositories cannot be searched either because the resources do not exist or you do not have permission to view them.',
  ]);

const makeIndexes = ({ organizations, people, repos, tickets }: Records, me: Account | undefined) => {
  const accounts = [...organizations, ...people];
  const known = (login: string): string => {
    if (!accounts.some((account) => sameText(account.login, login))) {
      throw unseen();
    }
    return login;
  };
  const ownerIs: Matcher<{ owner: Account }> = (row, value) => sameText(row.owner.login, known(value));
  const flag = (value: string): boolean => {
    if (value !== 'true' && value !== 'false') {
      throw invalid();
    }
    return value === 'true';
  };

  const repositories: Index<Repo> = {
    rows: repos,
    qualifiers: {
      user: ownerIs,
      org: ownerIs,
      repo: (row, value) => {
        if (!repos.some((repo) => sameText(repo.full_name, value))) {
          throw unseen();
        }
        return sameText(row.full_name, value);
      },
      language: (row, value) => sameText(row.language, value),
      stars: (row, value) => compares(row.stargazers_count, value, 'number'),
      forks: (row, value) => compares(row.forks_count, value, 'number'),
      created: (row, value) => compares(row.created_at, value, 'date'),
      pushed: (row, value) => compares(row.updated_at, value, 'date'),
      archived: (row, value) => row.archived === flag(value),
      // Only tells whether forks are among the rows.
      fork: (_, value) => flag(value) || true,
    },
    texts: { name: (row) => row.name, description: (row) => row.description },
    sorts: {
      stars: (row) => row.stargazers_count,
      forks: (row) => row.forks_count,
      updated: (row) => row.updated_at,
    },
    toJson: repoJson,
    hidden: (row, terms) => row.fork && !terms.some(({ name, value }) => name === 'fork' && value === 'true'),
  };

  const issues: Index<Issue> = {
    rows: tickets,
    qualifiers: {
      is: (row, value) => {
        switch (value) {
          case 'issue':
            return !row.isPull;
          case 'pr':
          case 'pull-request':
            return row.isPull;
          case 'open':
          case 'closed':
            return row.state === value;
          default:
            throw invalid();
        }
      },
      state: (row, value) => {
        if (value !== 'open' && value !== 'closed') {
          throw invalid();
        }
        return row.state === value;
      },
      repo: (row, value) => {
        if (!repos.some((repo) => sameText(repo.full_name, value))) {
          throw unseen();
        }
        return sameText(row.repo.full_name, value);
      },
      user: (row, value) => sameText(row.repo.owner.login, known(value)),
      org: (row, value) => sameText(row.repo.owner.login, known(value)),
      author: (row, value) => sameText(row.user.login, known(value)),
      involves: (row, value) => {
        if (value !== '@me' || !me) {
          throw invalid();
        }
        return row.user === me;
      },
      label: (row, value) => row.labels.some((label) => sameText(label, value)),
      language: (row, value) => sameText(row.repo.language, value),
      comments: (row, value) => compares(row.comments, value, 'number'),
      created: (row, value) => compares(row.created_at, value, 'date'),
      updated: (row, value) => compares(row.updated_at, value, 'date'),
    },
    texts: { title: (row) => row.title, body: (row) => row.body },
    sorts: {
      created: (row) => row.created_at,
      updated: (row) => row.updated_at,
      comments: (row) => row.comments,
    },
    toJson: issueJson,
    check: (terms) => {
      const kinds = new Set(['issue', 'pr', 'pull-request']);
      if (!terms.some(({ name, value, excluded }) => name === 'is' && kinds.has(value) && !excluded)) {
        throw invalid('Query must include is:issue or is:pull-request');
      }
    },
  };

  const users: Index<Account> = {
    rows: accounts,
    qualifiers: {
      type: (row, value) => {
        if (value !== 'user' && value !== 'org') {
          throw invalid();
        }
        return row.type === (value === 'user' ? 'User' : 'Organization');
      },
      user: (row, value) => sameText(row.login, value),
      org: (row, value) => sameText(row.login, value),
      followers: (row, value) => compares(row.followers, value, 'number'),
      repos: (row, value) => compares(repos.filter(({ owner }) => owner === row).length, value, 'number'),
    },
    texts: { login: (row) => row.login, name: (row) => row.name },
    sorts: {
      followers: (row) => row.followers,
      repositories: (row) => repos.filter(({ owner }) => owner === row).length,
      joined: (row) => row.id,
    },
    toJson: accountJson,
  };

  return { repositories, issues, users };
};

const readPage = (params: URLSearchParams): { page: number; size: number } => {
  const read = (name: string, fallback: number): number => {
    const text = params.get(name);
    if (text !== null && !/^[1-9]\d*$/.test(text)) {
      throw invalid();
    }
    return text === null ? fallback : Number(text);
  };
  const size = read('per_page', DEFAULT_PAGE_SIZE);
  if (size > MAX_PAGE_SIZE) {
    throw invalid(`per_page is over ${MAX_PAGE_SIZE}`);
  }
  return { page: read('page', 1), size };
};

const checkParams = (params: URLSearchParams, names: readonly string[]) => {
  for (const name of params.keys()) {
    if (!names.includes(name)) {
      throw new RefusedError(400, `Unknown parameter: ${name}`);
    }
  }
};

type Answer = { body: unknown; headers?: Record<string, string> };

/** The `Link` header of a page of `reachable` records; none on the last page. */
const linkOf = (url: URL, page: number, size: number, reachable: number): Record<string, string> => {
  if (page * size >= reachable) {
    return {};
  }
  const at = (number: number): string => {
    const next = new URL(url);
    next.searchParams.set('page', String(number));
    return next.href;
  };
  return { link: `<${at(page + 1)}>; rel="next", <${at(Math.ceil(reachable / size))}>; rel="last"` };
};

const search = <Row>(index: Index<Row>, url: URL, maxResults: number, incomplete: boolean): Answer => {
  const params = url.searchParams;
  checkParams(params, ['q', 'sort', 'order', 'per_page', 'page']);
  const { page, size } = readPage(params);
  const terms = parseQuery(params.get('q') ?? '');
  if (terms.length === 0) {
    throw invalid();
  }
  index.check?.(terms);
  const words = terms.filter(({ name }) => name === undefined);
  if (words.map(({ value }) => value).join(' ').length > MAX_QUERY_LENGTH) {
    throw invalid('The search is longer than 256 characters');
  }
  const scopes = terms.filter(({ name }) => name === 'in').flatMap(({ value }) => value.split(','));
  if (scopes.some((scope) => !Object.hasOwn(index.texts, scope))) {
    throw invalid();
  }
  const texts = (scopes.length > 0 ? scopes : Object.keys(index.texts).slice(0, 2)).map((scope) => index.texts[scope]);
  const qualifiers = terms.filter(
    (term): term is Term & { name: string } => term.name !== undefined && term.name !== 'in',
  );
  for (const { name } of qualifiers) {
    if (!Object.hasOwn(index.qualifiers, name)) {
      throw invalid(`Unknown qualifier: ${name}`);
    }
  }

  const matches = index.rows.filter(
    (row) =>
      !index.hidden?.(row, terms) &&
      words.every(({ value, excluded }) => texts.some((text) => holdsWord(text(row), value)) !== excluded) &&
      qualifiers.every(({ name, value, excluded }) =>
        // A repeated scope is a union, as GitHub reads it.
        excluded || !UNION.has(name)
          ? index.qualifiers[name](row, value) !== excluded
          : qualifiers.some(
              (other) => other.name === name && !other.excluded && index.qualifiers[name](row, other.value),
            ),
      ),
  );

  const sort = params.get('sort');
  const order = params.get('order') ?? 'desc';
  if ((sort !== null && !Object.hasOwn(index.sorts, sort)) || (order !== 'asc' && order !== 'desc')) {
    throw invalid();
  }
  if (sort !== null) {
    const key = index.sorts[sort];
    const sign = order === 'asc' ? 1 : -1;
    matches.sort((left, right) => sign * (key(left) < key(right) ? -1 : key(left) > key(right) ? 1 : 0));
  }
  if (page * size > maxResults) {
    throw invalid(`Only the first ${MAX_RESULTS} search results are available`);
  }
  const reachable = Math.min(matches.length, maxResults);
  return {
    body: {
      total_count: matches.length,
      incomplete_results: incomplete,
      items: matches.slice((page - 1) * size, Math.min(page * size, reachable)).map(index.toJson),
    },
    headers: linkOf(url, page, size, reachable),
  };
};

const UNION: ReadonlySet<string> = new Set(['repo', 'user', 'org']);

const LIST_SORTS: Readonly<Record<string, (repo: Repo) => string>> = {
  created: (repo) => repo.created_at,
  updated: (repo) => repo.updated_at,
  pushed: (repo) => repo.updated_at,
  full_name: (repo) => repo.full_name,
};

const list = <Row>(
  rows: readonly Row[],
  toJson: (row: Row) => Json,
  url: URL,
  names: readonly string[] = [],
): Answer => {
  checkParams(url.searchParams, ['per_page', 'page', ...names]);
  const { page, size } = readPage(url.searchParams);
  return {
    body: rows.slice((page - 1) * size, page * size).map(toJson),
    headers: linkOf(url, page, size, rows.length),
  };
};

const listRepos = (rows: readonly Repo[], url: URL): Answer => {
  const sort = url.searchParams.get('sort') ?? 'full_name';
  const direction = url.searchParams.get('direction') ?? (sort === 'full_name' ? 'asc' : 'desc');
  if (!Object.hasOwn(LIST_SORTS, sort) || (direction !== 'asc' && direction !== 'desc')) {
    throw invalid();
  }
  const key = LIST_SORTS[sort];
  const sign = direction === 'asc' ? 1 : -1;
  const sorted = [...rows].sort((left, right) => sign * (key(left) < key(right) ? -1 : key(left) > key(right) ? 1 : 0));
  return list(sorted, repoJson, url, ['sort', 'direction', 'type']);
};

/**
 * Makes a GitHub of the given size. The account of the token is `user-0`, which follows the next five users, belongs
 * to the first two organizations, and sees their repositories and its own.
 */
export const makeGitHubService = (
  size: GitHubSize,
  { token, searchLimit = Number.POSITIVE_INFINITY, maxResults = MAX_RESULTS }: GitHubServiceOptions = {},
): GitHubService => {
  const records = makeRecords(size);
  const { organizations, people, repos, tickets } = records;
  const me = people.at(0);
  const indexes = makeIndexes(records, me);
  const requests: string[] = [];
  const authorizations: (string | null)[] = [];
  let refusal: { status: number; after: number } | undefined;
  let searches = 0;
  let incomplete = false;

  const mine = () => {
    if (!me) {
      throw new RefusedError(401, 'Requires authentication');
    }
    return me;
  };
  const find = <Row>(rows: readonly Row[], matches: (row: Row) => boolean): Row => {
    const row = rows.find(matches);
    if (!row) {
      throw new RefusedError(404, 'Not Found');
    }
    return row;
  };
  const account = (rows: readonly Account[], login: string): Json => {
    const found = find(rows, (row) => sameText(row.login, login));
    return { ...accountJson(found), name: found.name, followers: found.followers, description: `About ${found.name}` };
  };

  const answer = (request: Request): Answer => {
    const url = new URL(request.url);
    const segments = url.pathname.slice(1).split('/').map(decodeURIComponent);
    if (request.method !== 'GET') {
      throw new RefusedError(405, `Method not allowed: ${request.method}`);
    }
    if (token !== undefined && request.headers.get('authorization') !== `Bearer ${token}`) {
      throw new RefusedError(401, 'Bad credentials');
    }
    const [head, second, third, fourth, fifth, ...rest] = segments;
    if (rest.length > 0) {
      throw new RefusedError(404, 'Not Found');
    }

    if (head === 'search' && third === undefined) {
      if (++searches > searchLimit) {
        throw new RefusedError(403, 'API rate limit exceeded', { 'x-ratelimit-remaining': '0' });
      }
      switch (second) {
        case 'repositories':
          return search(indexes.repositories, url, maxResults, incomplete);
        case 'issues':
          return search(indexes.issues, url, maxResults, incomplete);
        case 'users':
          return search(indexes.users, url, maxResults, incomplete);
      }
    }
    if (head === 'user' && third === undefined) {
      const self = mine();
      switch (second) {
        case 'repos':
          return listRepos(
            repos.filter(({ owner }) => owner === self || organizations.slice(0, 2).includes(owner)),
            url,
          );
        case 'orgs':
          return list(organizations.slice(0, 2), accountJson, url);
        case 'following':
          return list(people.slice(1, 6), accountJson, url);
      }
    }
    checkParams(
      url.searchParams,
      head === 'users' && third === 'repos' ? ['sort', 'direction', 'type', 'per_page', 'page'] : [],
    );
    if (head === 'users' && second !== undefined && third === 'repos' && fourth === undefined) {
      const owner = find([...organizations, ...people], (row) => sameText(row.login, second));
      return listRepos(
        repos.filter((repo) => repo.owner === owner),
        url,
      );
    }
    if (head === 'users' && second !== undefined && third === undefined) {
      return { body: account([...organizations, ...people], second) };
    }
    if (head === 'orgs' && second !== undefined && third === undefined) {
      return { body: account(organizations, second) };
    }
    if (head === 'repos' && second !== undefined && third !== undefined) {
      const repo = find(repos, (row) => sameText(row.full_name, `${second}/${third}`));
      if (fourth === undefined) {
        return { body: repoJson(repo) };
      }
      const ticket = find(tickets, (row) => row.repo === repo && String(row.number) === fifth);
      if (fourth === 'issues') {
        return { body: issueJson(ticket) };
      }
      if (fourth === 'pulls' && ticket.isPull) {
        return { body: pullJson(ticket) };
      }
    }
    throw new RefusedError(404, 'Not Found');
  };

  const serve = (request: Request): Response => {
    const { pathname, search: query } = new URL(request.url);
    requests.push(`${pathname}${query}`);
    authorizations.push(request.headers.get('authorization'));
    try {
      if (refusal && refusal.after === 0) {
        throw new RefusedError(refusal.status, refusal.status === 403 ? 'Resource not accessible' : 'Refused');
      }
      if (refusal) {
        refusal.after--;
      }
      const { body, headers } = answer(request);
      return Response.json(body, { headers });
    } catch (error) {
      if (error instanceof RefusedError) {
        const errors = error.details.map((message) => ({ message, resource: 'Search', field: 'q', code: 'invalid' }));
        return Response.json(
          { message: error.message, ...(errors.length > 0 && { errors }) },
          { status: error.status, headers: error.headers },
        );
      }
      throw error;
    }
  };

  return {
    // An `async` arrow turns a throw into a rejection, as `fetch` does.
    fetch: async (request) => serve(request),
    requests,
    authorizations,
    refuse: (status, after = 0) => {
      refusal = status === undefined ? undefined : { status, after };
    },
    setIncomplete: (value) => {
      incomplete = value;
    },
  };
};
