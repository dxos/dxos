//
// Copyright 2026 DXOS.org
//

// Reads the rows of the DXOS workspace from its services into files that git ignores, for the DxosWorkspace story.
// It sends read requests alone, and prints counts: never a row, a token or the body of a response.
// Usage: moon run plugin-explorer:fetch-workspace [-- hub github linear discord posthog]

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { refreshLinks } from '../src/containers/SpaceExplorerArticle/testing/dxos/links.ts';
import {
  FILES,
  type GroupMembers,
  type PersonLinks,
  type ServiceName,
  type Snapshot,
  SOURCES,
  type Table,
  normalizeAddress,
  tableOf,
  withService,
} from '../src/containers/SpaceExplorerArticle/testing/dxos/snapshot.ts';
import type { Row } from '../src/containers/SpaceExplorerArticle/testing/mapping.ts';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = resolve(PACKAGE, '../../..');
const OUTPUT = resolve(PACKAGE, FILES.directory);

const ORGANIZATION = 'dxos';
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

/** The most rows of each table, small enough that a page can make an object of each. */
const LIMITS = {
  accounts: 1000,
  waitlist: 1000,
  codes: 500,
  plans: 50,
  members: 200,
  memberEmails: 500,
  repos: 300,
  pulls: 500,
  issues: 300,
  releases: 200,
  workflows: 300,
  runs: 300,
  packages: 400,
  /** Of each package. */
  versions: 10,
  linear: 2000,
  /** Of each channel. */
  messages: 50,
  threads: 100,
  channels: 200,
  persons: 1000,
  posthog: 500,
} as const;

//
// Requests.
//

type Json = Readonly<Record<string, unknown>>;

const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The value at a `.`-separated path of a response. */
const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, name) => (isJson(node) ? node[name] : undefined), value);

const list = (value: unknown, path?: string): Json[] => {
  const found = path === undefined ? value : at(value, path);
  return Array.isArray(found) ? found.filter(isJson) : [];
};

const text = (value: unknown, path: string): string | null => {
  const found = at(value, path);
  return typeof found === 'string' && found.length > 0 ? found : typeof found === 'number' ? String(found) : null;
};

const number = (value: unknown, path: string): number | null => {
  const found = at(value, path);
  return typeof found === 'number' ? found : null;
};

const flag = (value: unknown, path: string): boolean | null => {
  const found = at(value, path);
  return typeof found === 'boolean' ? found : null;
};

/** The form the `email` key has in every table. */
const address = (value: unknown, path: string): string | null => {
  const found = text(value, path);
  return found === null ? null : normalizeAddress(found);
};

type RequestProps = {
  headers?: Record<string, string>;
  /** A GraphQL or HogQL query, which is sent as a POST and changes nothing. */
  query?: Json;
};

const RETRIES = 4;

/** The response as JSON. An error names the status and the path, since a body or a query string may hold anything. */
const request = async (url: string, { headers, query }: RequestProps = {}): Promise<unknown> => {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: query ? 'POST' : 'GET',
      headers: {
        'User-Agent': 'workspace-snapshot',
        'Accept': 'application/json',
        ...(query && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(query && { body: JSON.stringify(query) }),
    });
    const { host, pathname } = new URL(url);
    if (response.ok) {
      return response.json().catch(() => {
        // The parser's own message quotes the body.
        throw new Error(`no JSON from ${host}${pathname}`);
      });
    }
    // GitHub answers a heavy query with a 502 now and then.
    if (![429, 502, 503].includes(response.status) || attempt === RETRIES) {
      throw new Error(`${response.status} from ${host}${pathname}`);
    }
    const seconds = Number(response.headers.get('retry-after') ?? 1);
    await new Promise((done) => setTimeout(done, Math.min(seconds, 30) * 1000 + 100));
  }
};

const graphql = async (url: string, headers: Record<string, string>, query: string, variables: Json = {}) => {
  const response = await request(url, { headers, query: { query, variables } });
  const errors = list(response, 'errors');
  if (errors.length > 0) {
    throw new Error(`${errors.length} GraphQL errors from ${new URL(url).host}: ${text(errors[0], 'type') ?? 'error'}`);
  }
  return at(response, 'data');
};

/** Calls for each item, so many at a time, and gives the results in order. */
const each = async <T, R>(items: readonly T[], call: (item: T) => Promise<R>, concurrency = 8): Promise<R[]> => {
  const results: R[] = [];
  let next = 0;
  const work = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await call(items[index]);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  return results;
};

/** Follows the pages of a GraphQL connection until there are no more, or enough. */
const pages = async (
  limit: number,
  load: (cursor: string | null) => Promise<unknown>,
): Promise<{ nodes: Json[]; last: unknown }> => {
  const nodes: Json[] = [];
  let cursor: string | null = null;
  for (;;) {
    const connection: unknown = await load(cursor);
    nodes.push(...list(connection, 'nodes'));
    cursor = flag(connection, 'pageInfo.hasNextPage') ? text(connection, 'pageInfo.endCursor') : null;
    if (cursor === null || nodes.length >= limit) {
      return { nodes, last: connection };
    }
  }
};

const all = (rows: readonly Row[], limit: number, total = rows.length): Table => tableOf(rows, { limit, total });

const newest = (rows: readonly Row[], column: string): Row[] =>
  [...rows].sort((left, right) => String(right[column] ?? '').localeCompare(String(left[column] ?? '')));

//
// Credentials.
//

const secrets = (name: string): Record<string, string> => {
  const path = resolve(REPOSITORY, '.secrets', `${name}.env`);
  if (!existsSync(path)) {
    throw new Error(`no .secrets/${name}.env`);
  }
  const lines = readFileSync(path, 'utf8').matchAll(/^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/gm);
  return Object.fromEntries([...lines].map(([, name, value]) => [name, value.replace(/^(['"])(.*)\1$/, '$2')]));
};

const secret = (values: Record<string, string>, name: string): string => {
  const value = values[name];
  if (!value) {
    throw new Error(`no ${name}`);
  }
  return value;
};

//
// Services.
//

/** Gives an invitation code a name that cannot be redeemed, since a code nobody used yet is a secret. */
const nameCode = (code: string): string => createHash('sha256').update(code).digest('hex').slice(0, 10);

const fetchHub = async (): Promise<Record<string, Table>> => {
  // DX_HUB_ENV names another .secrets file, so the hub of a different environment needs no edit of the first.
  const values = secrets(process.env.DX_HUB_ENV ?? 'hub');
  const url = secret(values, 'DX_HUB_URL').replace(/\/$/, '');
  const headers = { Authorization: `Bearer ${secret(values, 'DX_HUB_API_KEY')}` };
  const load = async (path: string, name: string) => {
    const response = await request(`${url}/api/${path}`, { headers });
    // The waitlist is not wrapped as the others are.
    return list(isJson(at(response, 'data')) ? at(response, 'data') : response, name);
  };
  const [accounts, waitlist, plans, codes] = await Promise.all([
    load('account', 'accounts'),
    load('waitlist', 'entries'),
    load('plan', 'plans'),
    load('code', 'codes'),
  ]);
  return {
    account: all(
      accounts.map((row) => ({
        identityDid: text(row, 'identityDid'),
        name: text(row, 'name'),
        email: address(row, 'email'),
        emailVerified: flag(row, 'emailVerified'),
        plan: text(row, 'plan') ?? text(row, 'planName'),
        status: text(row, 'status'),
        createdAt: text(row, 'createdAt'),
        invitationsRemaining: number(row, 'invitationsRemaining'),
      })),
      LIMITS.accounts,
    ),
    waitlist: all(
      waitlist.map((row, index) => ({
        id: text(row, 'id') ?? address(row, 'email') ?? String(index),
        email: address(row, 'email'),
        name: text(row, 'name'),
        status: text(row, 'status'),
        createdAt: text(row, 'created'),
        identityDid: text(row, 'identityDid'),
      })),
      LIMITS.waitlist,
    ),
    plan: all(
      plans.map((row) => ({
        name: text(row, 'name'),
        limits: JSON.stringify(at(row, 'limits') ?? []),
        createdAt: text(row, 'createdAt'),
      })),
      LIMITS.plans,
    ),
    code: all(
      codes.map((row) => ({
        code: nameCode(text(row, 'code') ?? ''),
        createdAt: text(row, 'createdAt'),
        redeemedByIdentityDid: text(row, 'redeemedByIdentityDid'),
        redeemedAt: text(row, 'redeemedAt'),
        maxRedemptions: number(row, 'maxRedemptions'),
        redemptionCount: number(row, 'redemptionCount'),
        revokedAt: text(row, 'revokedAt'),
        discordUserId: text(row, 'discordUserId'),
        // The hub keeps the id to itself, and notes the name of the user that a code was made for.
        discordUsername: /^Discord: (\S+)$/.exec(text(row, 'note') ?? '')?.[1] ?? null,
      })),
      LIMITS.codes,
    ),
  };
};

const GITHUB_API = 'https://api.github.com';

const githubHeaders = () => ({
  Authorization: `Bearer ${execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim()}`,
});

const PAGE = 'pageInfo { hasNextPage endCursor }';

/** The names of the packages this repository publishes; npm has no list of a scope to ask for. */
const packageNames = (): string[] =>
  execFileSync('git', ['ls-files', '*package.json'], { cwd: REPOSITORY, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path.startsWith('packages/'))
    .flatMap((path) => {
      const manifest: unknown = JSON.parse(readFileSync(resolve(REPOSITORY, path), 'utf8'));
      const name = text(manifest, 'name');
      return name?.startsWith('@dxos/') && !flag(manifest, 'private') ? [name] : [];
    });

/** The oldest commit of each address that wrote one, which is surely pushed. */
const authorCommits = (): { hash: string; name: string; email: string }[] => {
  const log = execFileSync('git', ['log', '--reverse', '--format=%H%x09%aN%x09%aE'], {
    cwd: REPOSITORY,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  const authors = new Map<string, { hash: string; name: string; email: string }>();
  for (const line of log.split('\n').filter(Boolean)) {
    const [hash, name, email] = line.split('\t');
    const key = normalizeAddress(email);
    if (!authors.has(key)) {
      authors.set(key, { hash, name, email: key });
    }
  }
  return [...authors.values()];
};

const fetchNpm = async (releaseTags: ReadonlySet<string>): Promise<Record<string, Table>> => {
  const found = await each(packageNames(), async (name) => {
    try {
      const document = await request(`https://registry.npmjs.org/${name.replace('/', '%2F')}`);
      const times = at(document, 'time');
      const published = isJson(times)
        ? Object.entries(times).filter(([version]) => version !== 'created' && version !== 'modified')
        : [];
      const tags = Object.entries(at(document, 'dist-tags') ?? {}).map(([tag, version]) => [tag, String(version)]);
      const repo = text(document, 'repository.url')?.match(/github\.com[/:]([^/]+\/[^/.]+)/)?.[1] ?? null;
      return {
        name,
        description: text(document, 'description'),
        repo,
        tags,
        published: published
          .map(([version, time]) => ({ version, time: String(time) }))
          .sort((left, right) => right.time.localeCompare(left.time)),
        maintainers: list(document, 'maintainers').map((row) => ({
          name: text(row, 'name'),
          email: address(row, 'email'),
        })),
      };
    } catch (error) {
      // A package that was never published is not there; any other failure is one.
      if (error instanceof Error && error.message.startsWith('404 ')) {
        return undefined;
      }
      throw error;
    }
  });
  const packages = found.filter((entry) => entry !== undefined);
  const tagsOf = (tags: readonly string[][], version: string) => tags.filter(([, of]) => of === version);
  const releases = new Map<string, { repo: string; version: string; packages: number; tags: Set<string> }>();
  for (const { repo, tags, published } of packages) {
    for (const { version } of published) {
      if (repo !== null && releaseTags.has(`${repo}@v${version}`)) {
        const release = releases.get(`${repo}@${version}`) ?? { repo, version, packages: 0, tags: new Set() };
        release.packages++;
        tagsOf(tags, version).forEach(([tag]) => release.tags.add(tag));
        releases.set(`${repo}@${version}`, release);
      }
    }
  }
  const maintainers = new Map(packages.flatMap((entry) => entry.maintainers).map((row) => [row.name, row]));
  return {
    packages: all(
      packages.map(({ name, description, repo, tags }) => ({
        name,
        description,
        repo,
        latest: tags.find(([tag]) => tag === 'latest')?.[1] ?? null,
      })),
      LIMITS.packages,
    ),
    versions: {
      rows: packages.flatMap(({ name, repo, tags, published }) =>
        published.slice(0, LIMITS.versions).map(({ version, time }) => ({
          name,
          repo,
          version,
          publishedAt: time,
          distTags:
            tagsOf(tags, version)
              .map(([tag]) => tag)
              .join(', ') || null,
        })),
      ),
      window: {
        limit: LIMITS.versions * packages.length,
        total: packages.reduce((sum, { published }) => sum + published.length, 0),
        of: `the last ${LIMITS.versions} of each package`,
      },
    },
    package_releases: all(
      [...releases.values()].map(({ tags, ...release }) => ({ ...release, distTags: [...tags].join(', ') || null })),
      LIMITS.releases,
    ),
    maintainers: all([...maintainers.values()], LIMITS.members),
  };
};

const fetchGithub = async (): Promise<Record<string, Table>> => {
  const headers = githubHeaders();
  const query = (body: string, variables: Json = {}) => graphql(`${GITHUB_API}/graphql`, headers, body, variables);
  const since = (days: number) => new Date(NOW - days * DAY).toISOString().slice(0, 10);

  const organization = await query(
    `query ($login: String!) { organization(login: $login) {
      membersWithRole(first: 100) { totalCount nodes { id login name createdAt } }
      teams(first: 100) { totalCount nodes { id slug name description privacy } }
    } }`,
    { login: ORGANIZATION },
  );
  const members = list(organization, 'organization.membersWithRole.nodes');
  const teams = list(organization, 'organization.teams.nodes');

  const repositories = await pages(LIMITS.repos, async (cursor) =>
    at(
      await query(
        `query ($login: String!, $cursor: String) { organization(login: $login) {
          repositories(first: 25, after: $cursor, orderBy: { field: PUSHED_AT, direction: DESC }) {
            totalCount ${PAGE}
            nodes {
              nameWithOwner name description url isPrivate isArchived pushedAt stargazerCount
              primaryLanguage { name } defaultBranchRef { name }
              releases(first: 30, orderBy: { field: CREATED_AT, direction: DESC }) {
                totalCount nodes { tagName name description publishedAt url isPrerelease isDraft }
              }
            }
          }
        } }`,
        { login: ORGANIZATION, cursor },
      ),
      'organization.repositories',
    ),
  );
  const repos = repositories.nodes.map((row) => ({
    fullName: text(row, 'nameWithOwner'),
    owner: ORGANIZATION,
    name: text(row, 'name'),
    description: text(row, 'description'),
    url: text(row, 'url'),
    visibility: flag(row, 'isPrivate') ? 'private' : 'public',
    archived: flag(row, 'isArchived'),
    pushedAt: text(row, 'pushedAt'),
    stars: number(row, 'stargazerCount'),
    language: text(row, 'primaryLanguage.name'),
    defaultBranch: text(row, 'defaultBranchRef.name'),
  }));
  const releases = repositories.nodes.flatMap((repo) =>
    list(repo, 'releases.nodes')
      .filter((row) => !flag(row, 'isDraft'))
      .map((row) => ({
        repo: text(repo, 'nameWithOwner'),
        visibility: flag(repo, 'isPrivate') ? 'private' : 'public',
        tag: text(row, 'tagName'),
        name: text(row, 'name'),
        notes: text(row, 'description')?.slice(0, 2000) ?? null,
        publishedAt: text(row, 'publishedAt'),
        url: text(row, 'url'),
        prerelease: flag(row, 'isPrerelease'),
      })),
  );

  const search = async (filter: string, fields: string, limit: number) => {
    const { nodes, last } = await pages(limit, async (cursor) =>
      at(
        await query(
          `query ($filter: String!, $cursor: String) {
            search(query: $filter, type: ISSUE, first: 50, after: $cursor) { issueCount ${PAGE} nodes { ${fields} } }
          }`,
          { filter: `org:${ORGANIZATION} ${filter} sort:updated-desc`, cursor },
        ),
        'search',
      ),
    );
    return { nodes, total: number(last, 'issueCount') ?? nodes.length };
  };
  const COMMON = `number title url createdAt updatedAt state author { login } repository { nameWithOwner name isPrivate }`;
  const PULL = `... on PullRequest { ${COMMON} isDraft baseRefName headRefName headRefOid additions deletions }`;
  const ISSUE = `... on Issue { ${COMMON} assignees(first: 1) { nodes { login } } }`;
  const common = (row: Json) => ({
    repo: text(row, 'repository.nameWithOwner'),
    owner: ORGANIZATION,
    repoName: text(row, 'repository.name'),
    visibility: flag(row, 'repository.isPrivate') ? 'private' : 'public',
    number: number(row, 'number'),
    title: text(row, 'title'),
    url: text(row, 'url'),
    state: text(row, 'state'),
    author: text(row, 'author.login'),
    createdAt: text(row, 'createdAt'),
    updatedAt: text(row, 'updatedAt'),
  });
  const windowOf = async (kind: string, fields: string, limit: number) => {
    const [open, changed] = await Promise.all([
      search(`is:${kind} is:open`, fields, limit),
      search(`is:${kind} -is:open updated:>=${since(30)}`, fields, limit),
    ]);
    // What changes between two pages is given twice.
    const nodes = new Map([...open.nodes, ...changed.nodes].map((row) => [text(row, 'url'), row]));
    return { nodes: [...nodes.values()], total: open.total + changed.total };
  };
  const [pulls, issues] = await Promise.all([
    windowOf('pr', PULL, LIMITS.pulls),
    windowOf('issue', ISSUE, LIMITS.issues),
  ]);

  const active = repos.filter(({ archived }) => !archived);
  const workflows = (
    await each(active, async ({ fullName, visibility }) =>
      list(
        await request(`${GITHUB_API}/repos/${fullName}/actions/workflows?per_page=100`, { headers }),
        'workflows',
      ).map((row) => ({
        id: text(row, 'id'),
        repo: fullName,
        visibility,
        name: text(row, 'name'),
        path: text(row, 'path'),
        state: text(row, 'state'),
      })),
    )
  ).flat();
  const pushed = active.filter(({ pushedAt }) => pushedAt !== null && Date.parse(pushedAt) > NOW - 7 * DAY);
  const runs = await each(pushed, async ({ fullName, visibility }) => {
    const rows: Json[] = [];
    let total = 0;
    for (let page = 1; page <= LIMITS.runs / 100; page++) {
      const found = await request(
        `${GITHUB_API}/repos/${fullName}/actions/runs?created=%3E%3D${since(7)}&per_page=100&page=${page}`,
        { headers },
      );
      total = number(found, 'total_count') ?? 0;
      rows.push(...list(found, 'workflow_runs'));
      if (rows.length >= total) {
        break;
      }
    }
    return {
      total,
      rows: rows.map((row) => ({
        id: text(row, 'id'),
        repo: fullName,
        visibility,
        workflowId: text(row, 'workflow_id'),
        title: text(row, 'display_title') ?? text(row, 'name'),
        event: text(row, 'event'),
        status: text(row, 'status'),
        conclusion: text(row, 'conclusion'),
        commit: text(row, 'head_sha'),
        branch: text(row, 'head_branch'),
        pullNumber: number(list(row, 'pull_requests')[0], 'number'),
        actor: text(row, 'actor.login'),
        attempt: number(row, 'run_attempt'),
        startedAt: text(row, 'run_started_at'),
        url: text(row, 'html_url'),
      })),
    };
  });

  // A profile gives an address where its owner shows it; the others are read from the commits of a member.
  const login = (member: Json) => text(member, 'login');
  const profiles = await each(members, async (member) => {
    const profile = await request(`${GITHUB_API}/users/${login(member)}`, { headers });
    return { login: login(member), name: text(profile, 'name'), email: address(profile, 'email') };
  });
  const recent = await each(members, async (member) => {
    const commits = await query(
      `query ($owner: String!, $author: ID!) { organization(login: $owner) {
        repositories(first: 25, orderBy: { field: PUSHED_AT, direction: DESC }) { nodes {
          defaultBranchRef { target { ... on Commit {
            history(first: 30, author: { id: $author }) { nodes { author { name email } } }
          } } }
        } }
      } }`,
      { owner: ORGANIZATION, author: text(member, 'id') },
    );
    return list(commits, 'organization.repositories.nodes')
      .flatMap((repo) => list(repo, 'defaultBranchRef.target.history.nodes'))
      .map((row) => ({ login: login(member), name: text(row, 'author.name'), email: address(row, 'author.email') }));
  });
  // GitHub says whose address each author of this repository has, by one commit of each.
  const commits = authorCommits();
  const owners = await query(
    `query ($owner: String!) { repository(owner: $owner, name: "dxos") {
      ${commits.map(({ hash }, index) => `c${index}: object(oid: "${hash}") { ... on Commit { author { user { login } } } }`).join('\n')}
    } }`,
    { owner: ORGANIZATION },
  );
  const logins = new Set(members.map(login));
  const authored = commits.map(({ name, email }, index) => ({
    login: text(owners, `repository.c${index}.author.user.login`),
    name,
    email,
  }));
  const emails = new Map(
    [...profiles, ...recent.flat(), ...authored]
      .filter((row) => logins.has(row.login) && row.email && !row.email.endsWith('noreply.github.com'))
      .map((row) => [`${row.login} ${row.email}`, row]),
  );

  const npm = await fetchNpm(new Set(releases.map(({ repo, tag }) => `${repo}@${tag}`)));
  return {
    members: all(
      members.map((row) => ({
        login: text(row, 'login'),
        name: text(row, 'name'),
        createdAt: text(row, 'createdAt'),
      })),
      LIMITS.members,
      number(organization, 'organization.membersWithRole.totalCount') ?? members.length,
    ),
    member_emails: all([...emails.values()], LIMITS.memberEmails),
    teams: all(
      teams.map((row) => ({
        id: text(row, 'id'),
        slug: text(row, 'slug'),
        name: text(row, 'name'),
        description: text(row, 'description'),
        private: text(row, 'privacy') === 'SECRET',
      })),
      LIMITS.members,
    ),
    repos: all(repos, LIMITS.repos, number(repositories.last, 'totalCount') ?? repos.length),
    pulls: tableOf(
      newest(
        pulls.nodes.map((row) => ({
          ...common(row),
          draft: flag(row, 'isDraft'),
          baseBranch: text(row, 'baseRefName'),
          headBranch: text(row, 'headRefName'),
          headSha: text(row, 'headRefOid'),
          additions: number(row, 'additions'),
          deletions: number(row, 'deletions'),
        })),
        'updatedAt',
      ),
      { limit: LIMITS.pulls, total: pulls.total, of: 'open, or changed in the last 30 days' },
    ),
    issues: tableOf(
      newest(
        issues.nodes.map((row) => ({
          ...common(row),
          assignee: text(list(row, 'assignees.nodes')[0], 'login'),
        })),
        'updatedAt',
      ),
      { limit: LIMITS.issues, total: issues.total, of: 'open, or changed in the last 30 days' },
    ),
    releases: tableOf(newest(releases, 'publishedAt'), {
      limit: LIMITS.releases,
      total: repositories.nodes.reduce((sum, row) => sum + (number(row, 'releases.totalCount') ?? 0), 0),
      of: 'the last 30 of each repository',
    }),
    workflows: all(workflows, LIMITS.workflows),
    runs: tableOf(
      newest(
        runs.flatMap(({ rows }) => rows),
        'startedAt',
      ),
      { limit: LIMITS.runs, total: runs.reduce((sum, { total }) => sum + total, 0), of: 'the last 7 days' },
    ),
    ...npm,
  };
};

/** The label of the issues that are made of what users send from the application. */
const FEEDBACK_LABEL = 'Composer Feedback Form';

const fetchLinear = async (): Promise<Record<string, Table>> => {
  const headers = { Authorization: secret(secrets('linear'), 'LINEAR_API_KEY') };
  const connection = async (name: string, fields: string) => {
    const { nodes } = await pages(LIMITS.linear, async (cursor) =>
      at(
        await graphql(
          'https://api.linear.app/graphql',
          headers,
          `query ($cursor: String) { ${name}(first: 100, after: $cursor) { ${PAGE} nodes { ${fields} } } }`,
          { cursor },
        ),
        name,
      ),
    );
    return nodes;
  };
  const [users, teams, projects, documents] = await Promise.all([
    connection('users', 'id name displayName email admin active createdAt gitHubUserId'),
    connection('teams', 'id key name description private'),
    connection('projects', 'id name state targetDate url lead { id } teams(first: 1) { nodes { id } }'),
    connection('documents', 'id title url createdAt updatedAt creator { id } project { id }'),
  ]);
  const issues = await connection(
    'issues',
    `id identifier title url priority createdAt updatedAt state { name } team { id } assignee { id } creator { id } project { id }
     attachments(first: 10) { nodes { url } }`,
  );
  const reports = await graphql(
    'https://api.linear.app/graphql',
    headers,
    `
      query ($label: String!) {
        issues(first: 250, filter: { labels: { name: { eqIgnoreCase: $label } } }) {
          nodes {
            id
            identifier
            url
            createdAt
            description
            state {
              name
            }
            team {
              id
            }
          }
        }
      }
    `,
    { label: FEEDBACK_LABEL },
  );
  // The tracker names an account by its number, which is no key of a member.
  const github = new Map(
    await each(
      users.flatMap((row) => text(row, 'gitHubUserId') ?? []),
      async (id): Promise<[string, string | null]> => [
        id,
        text(await request(`${GITHUB_API}/user/${id}`, { headers: githubHeaders() }), 'login'),
      ],
    ),
  );
  const attachments = issues.flatMap((issue) =>
    list(issue, 'attachments.nodes').map((row) => ({
      issueId: text(issue, 'id'),
      teamId: text(issue, 'team.id'),
      url: text(row, 'url'),
    })),
  );
  return {
    users: all(
      users.map((row) => ({
        id: text(row, 'id'),
        name: text(row, 'name'),
        displayName: text(row, 'displayName'),
        email: address(row, 'email'),
        admin: flag(row, 'admin'),
        active: flag(row, 'active'),
        createdAt: text(row, 'createdAt'),
        githubLogin: github.get(text(row, 'gitHubUserId') ?? '') ?? null,
      })),
      LIMITS.linear,
    ),
    // Of what the user wrote nothing is taken: only who sent it, and as which response.
    feedback: tableOf(
      list(reports, 'issues.nodes').map((row) => {
        const body = text(row, 'description') ?? '';
        return {
          id: text(row, 'id'),
          identifier: text(row, 'identifier'),
          teamId: text(row, 'team.id'),
          url: text(row, 'url'),
          state: text(row, 'state.name'),
          createdAt: text(row, 'createdAt'),
          senderId: /PostHog person:\W*`([^`]+)`/.exec(body)?.[1] ?? null,
          responseId: /survey-response:\W*`([0-9a-f-]{36})`/.exec(body)?.[1] ?? null,
        };
      }),
      { limit: 250, of: `labelled ${FEEDBACK_LABEL}` },
    ),
    teams: all(
      teams.map((row) => ({
        id: text(row, 'id'),
        key: text(row, 'key'),
        name: text(row, 'name'),
        description: text(row, 'description'),
        private: flag(row, 'private'),
      })),
      LIMITS.linear,
    ),
    projects: all(
      projects.map((row) => ({
        id: text(row, 'id'),
        name: text(row, 'name'),
        state: text(row, 'state'),
        targetDate: text(row, 'targetDate'),
        url: text(row, 'url'),
        leadId: text(row, 'lead.id'),
        teamId: text(list(row, 'teams.nodes')[0], 'id'),
      })),
      LIMITS.linear,
    ),
    documents: all(
      documents.map((row) => ({
        id: text(row, 'id'),
        title: text(row, 'title'),
        url: text(row, 'url'),
        updatedAt: text(row, 'updatedAt'),
        creatorId: text(row, 'creator.id'),
        projectId: text(row, 'project.id'),
      })),
      LIMITS.linear,
    ),
    issues: all(
      issues.map((row) => ({
        id: text(row, 'id'),
        identifier: text(row, 'identifier'),
        title: text(row, 'title'),
        url: text(row, 'url'),
        priority: number(row, 'priority'),
        state: text(row, 'state.name'),
        createdAt: text(row, 'createdAt'),
        updatedAt: text(row, 'updatedAt'),
        teamId: text(row, 'team.id'),
        assigneeId: text(row, 'assignee.id'),
        creatorId: text(row, 'creator.id'),
        projectId: text(row, 'project.id'),
      })),
      LIMITS.linear,
    ),
    attachments: all(attachments, LIMITS.linear * 2),
  };
};

/** The channel types that hold messages: text, announcements and threads. */
const TEXT_CHANNELS = [0, 5];

/** The permission to see a channel. */
const VIEW_CHANNEL = 1n << 10n;

const fetchDiscord = async (): Promise<Record<string, Table>> => {
  const values = secrets('discord');
  const guild = secret(values, 'DISCORD_GUILD_ID');
  const headers = { Authorization: `Bot ${secret(values, 'DISCORD_TOKEN')}` };
  const api = (path: string) => request(`https://discord.com/api/v10/${path}`, { headers });

  const found = list(await api(`guilds/${guild}/channels`));
  const channels = found
    .filter((row) => TEXT_CHANNELS.includes(number(row, 'type') ?? -1))
    .map((row) => {
      // The role everybody has goes by the id of the server.
      const everybody = list(row, 'permission_overwrites').find((entry) => text(entry, 'id') === guild);
      const isPrivate = (BigInt(text(everybody, 'deny') ?? 0) & VIEW_CHANNEL) !== 0n;
      return {
        id: text(row, 'id'),
        name: text(row, 'name'),
        topic: text(row, 'topic'),
        visibility: isPrivate ? 'private' : 'public',
      };
    });
  const byId = new Map(channels.map((row) => [row.id, row]));
  const threads = list(await api(`guilds/${guild}/threads/active`), 'threads').map((row) => ({
    id: text(row, 'id'),
    name: text(row, 'name'),
    channelId: text(row, 'parent_id'),
    ownerId: text(row, 'owner_id'),
    messageCount: number(row, 'message_count'),
    createdAt: text(row, 'thread_metadata.create_timestamp'),
    // A thread of a channel the listing left out may be anything, so it is held as private.
    visibility: byId.get(text(row, 'parent_id'))?.visibility ?? 'private',
  }));

  const places = [
    ...channels.map(({ id, name, visibility }) => ({ id, name, visibility, threadId: null })),
    ...threads.map(({ id, channelId, visibility }) => ({
      id: channelId,
      name: byId.get(channelId)?.name ?? null,
      visibility,
      threadId: id,
    })),
  ];
  const messages = await each(
    places,
    async ({ id, name, visibility, threadId }) => {
      const rows = await api(`channels/${threadId ?? id}/messages?limit=${LIMITS.messages}`).catch((error: unknown) => {
        // The bot is not in every private channel.
        if (error instanceof Error && error.message.startsWith('403 ')) {
          return [];
        }
        throw error;
      });
      return list(rows).map((row) => ({
        id: text(row, 'id'),
        channelId: id,
        channelName: name,
        visibility,
        threadId,
        createdAt: text(row, 'timestamp'),
        text: text(row, 'content') ?? '',
        authorId: text(row, 'author.id'),
        username: text(row, 'author.username'),
        displayName: text(row, 'author.global_name'),
        bot: flag(row, 'author.bot') ?? false,
      }));
    },
    3,
  );
  const rows = messages.flat();
  const authors = new Map(
    rows.map(({ authorId, username, displayName, bot }) => [authorId, { id: authorId, username, displayName, bot }]),
  );
  // A message does not say what its author is called on this server. One who left it is no member.
  const nicknames = new Map(
    await each(
      [...authors.values()].filter(({ bot }) => !bot),
      async ({ id }): Promise<[string | null, string | null]> => {
        const member = await api(`guilds/${guild}/members/${id}`).catch((error: unknown) => {
          if (error instanceof Error && error.message.startsWith('404 ')) {
            return undefined;
          }
          throw error;
        });
        return [id, text(member, 'nick')];
      },
      3,
    ),
  );
  return {
    authors: tableOf(
      [...authors.values()].map((row) => ({ ...row, nickname: nicknames.get(row.id) ?? null })),
      { limit: LIMITS.persons, of: 'who wrote one of the messages' },
    ),
    channels: all(channels, LIMITS.channels),
    threads: tableOf(threads, { limit: LIMITS.threads, of: 'active' }),
    messages: {
      rows: rows.map(({ username: _username, displayName: _displayName, ...row }) => row),
      window: {
        limit: LIMITS.messages * places.length,
        of: `the last ${LIMITS.messages} of each channel and thread`,
      },
    },
  };
};

const fetchPosthog = async (): Promise<Record<string, Table>> => {
  const values = secrets('posthog');
  const headers = { Authorization: `Bearer ${secret(values, 'POSTHOG_PERSONAL_API_KEY')}` };
  const url = `${secret(values, 'POSTHOG_API_HOST').replace(/\/$/, '')}/api/projects/${secret(values, 'POSTHOG_PROJECT_ID')}`;
  const load = async (path: string, limit: number) => {
    const rows: Json[] = [];
    let total: number | null = null;
    for (;;) {
      const page = await request(`${url}/${path}?limit=100&offset=${rows.length}`, { headers });
      const results = list(page, 'results');
      rows.push(...results);
      total = number(page, 'count');
      if (results.length === 0 || text(page, 'next') === null || rows.length >= limit) {
        return { rows, total: total ?? rows.length };
      }
    }
  };
  const [persons, events, insights, dashboards, tickets, activity, responses] = await Promise.all([
    load('persons/', LIMITS.persons),
    load('event_definitions/', LIMITS.posthog),
    load('insights/', LIMITS.posthog),
    load('dashboards/', LIMITS.posthog),
    load('conversations/tickets/', LIMITS.posthog),
    request(`${url}/query/`, {
      headers,
      query: {
        query: {
          kind: 'HogQLQuery',
          query:
            'select toString(person_id), count(), max(timestamp) from events ' +
            `where timestamp > now() - interval 90 day group by person_id limit ${LIMITS.persons}`,
        },
      },
    }),
    request(`${url}/query/`, {
      headers,
      query: {
        query: {
          kind: 'HogQLQuery',
          query:
            "select toString(uuid), distinct_id, toString(timestamp) from events where event = 'survey sent' " +
            `and timestamp > now() - interval 730 day limit ${LIMITS.posthog}`,
        },
      },
    }),
  ]);
  const results = at(activity, 'results');
  const answers = at(responses, 'results');
  const counts = new Map(
    (Array.isArray(results) ? results : []).flatMap((row): [string, { events: number; lastSeen: string }][] =>
      Array.isArray(row) ? [[String(row[0]), { events: Number(row[1]), lastSeen: String(row[2]) }]] : [],
    ),
  );
  return {
    persons: all(
      persons.rows.map((row) => {
        const ids = at(row, 'distinct_ids');
        const distinct = Array.isArray(ids) ? ids.map(String) : [];
        const did = distinct.find((id) => id.startsWith('did:')) ?? null;
        const seen = counts.get(text(row, 'uuid') ?? text(row, 'id') ?? '');
        // Neither a place nor a network address is taken, though the service has both.
        return {
          distinctId: did ?? distinct[0] ?? null,
          identityDid: did,
          email: address(row, 'properties.email'),
          firstSeen: text(row, 'created_at'),
          lastSeen: seen?.lastSeen ?? null,
          events: seen?.events ?? 0,
        };
      }),
      LIMITS.persons,
      persons.total,
    ),
    person_ids: tableOf(
      persons.rows.flatMap((row) => {
        const ids = at(row, 'distinct_ids');
        const distinct = Array.isArray(ids) ? ids.map(String) : [];
        const distinctId = distinct.find((id) => id.startsWith('did:')) ?? distinct[0];
        return distinct
          .filter((id) => id !== distinctId)
          .map((id) => ({ distinctId, otherId: id, identityDid: id.startsWith('did:') ? id : null }));
      }),
      { limit: LIMITS.persons * 5, of: 'of the persons taken' },
    ),
    // What was written, and the address with it, are left where they are.
    tickets: all(
      tickets.rows.map((row) => ({
        id: text(row, 'id'),
        number: number(row, 'ticket_number'),
        status: text(row, 'status'),
        createdAt: text(row, 'created_at'),
        senderId: text(row, 'distinct_id'),
      })),
      LIMITS.posthog,
      tickets.total,
    ),
    survey_responses: tableOf(
      (Array.isArray(answers) ? answers : []).flatMap((row): Row[] =>
        Array.isArray(row) ? [{ id: String(row[0]), senderId: String(row[1]), createdAt: String(row[2]) }] : [],
      ),
      { limit: LIMITS.posthog, of: 'the last two years' },
    ),
    events: all(
      events.rows.map((row) => ({
        name: text(row, 'name'),
        description: text(row, 'description'),
        createdAt: text(row, 'created_at'),
        lastSeenAt: text(row, 'last_seen_at'),
      })),
      LIMITS.posthog,
      events.total,
    ),
    insights: all(
      insights.rows.map((row) => {
        const on = at(row, 'dashboards');
        return {
          id: text(row, 'short_id'),
          name: text(row, 'name') ?? text(row, 'derived_name'),
          description: text(row, 'description'),
          updatedAt: text(row, 'last_modified_at'),
          dashboardId: Array.isArray(on) && on.length > 0 ? String(on[0]) : null,
        };
      }),
      LIMITS.posthog,
      insights.total,
    ),
    dashboards: all(
      dashboards.rows.map((row) => ({
        id: text(row, 'id'),
        name: text(row, 'name'),
        description: text(row, 'description'),
        pinned: flag(row, 'pinned'),
        createdAt: text(row, 'created_at'),
      })),
      LIMITS.posthog,
      dashboards.total,
    ),
  };
};

const SERVICES: Record<ServiceName, () => Promise<Record<string, Table>>> = {
  hub: fetchHub,
  github: fetchGithub,
  linear: fetchLinear,
  discord: fetchDiscord,
  posthog: fetchPosthog,
};

const isService = (name: string): name is ServiceName => name in SERVICES;

//
// Files.
//

const pathOf = (name: string) => resolve(OUTPUT, name);

const save = (name: string, value: unknown): void =>
  writeFileSync(pathOf(name), `${JSON.stringify(value, undefined, 1)}\n`, { mode: 0o600 });

const EMPTY: Snapshot = { taken: '', mounts: {}, windows: {}, failed: {} };

const readSnapshot = (): Snapshot =>
  existsSync(pathOf(FILES.snapshot))
    ? { ...EMPTY, ...JSON.parse(readFileSync(pathOf(FILES.snapshot), 'utf8')) }
    : EMPTY;

/** Writes the files a person keeps, and leaves what is in them by hand as it is. */
const keepFiles = (snapshot: Snapshot): string[] => {
  const written: string[] = [];
  const kept: PersonLinks = existsSync(pathOf(FILES.links))
    ? JSON.parse(readFileSync(pathOf(FILES.links), 'utf8'))
    : { links: [] };
  const links = refreshLinks(snapshot, kept);
  const suggested = links.links.filter(({ source }) => source === 'suggested').length;
  console.log(`links: ${suggested} suggested, ${links.links.length - suggested} kept by hand`);
  if (JSON.stringify(links) !== JSON.stringify(kept) || !existsSync(pathOf(FILES.links))) {
    save(FILES.links, links);
    written.push(FILES.links);
  }
  // Who is in a group is for a person to say: a service has bots and strangers among its members.
  if (!existsSync(pathOf(FILES.members))) {
    const members: GroupMembers = { groups: { 'core-team': [], 'hub-admins': [], 'community': [] } };
    save(FILES.members, members);
    written.push(FILES.members);
  }
  return written;
};

const main = async () => {
  const names = process.argv.slice(2).filter((name) => name !== '--');
  const unknown = names.filter((name) => !isService(name));
  if (unknown.length > 0) {
    throw new Error(`no service ${unknown.join(', ')}; there are ${Object.keys(SERVICES).join(', ')}`);
  }
  const services = (names.length > 0 ? names : Object.keys(SERVICES)).filter(isService);
  mkdirSync(OUTPUT, { recursive: true, mode: 0o700 });

  // Services that are not asked for keep the rows they had.
  let snapshot = { ...readSnapshot(), taken: new Date(NOW).toISOString() };
  const results = await Promise.all(
    services.map(async (name) => {
      const started = Date.now();
      try {
        return { name, tables: await SERVICES[name](), seconds: (Date.now() - started) / 1000 };
      } catch (error) {
        return { name, error: error instanceof Error ? error.message : 'failed', seconds: 0 };
      }
    }),
  );
  for (const { name, tables, error, seconds } of results) {
    const source = SOURCES[name];
    if (tables) {
      snapshot = withService(snapshot, source, tables);
      console.log(`${name}: ${seconds.toFixed(1)} s`);
      for (const [table, { rows, window }] of Object.entries(tables)) {
        console.log(`  ${table}: ${rows.length} of ${window.total ?? 'unknown'}, limit ${window.limit}`);
      }
    } else {
      snapshot = withService(snapshot, source, {});
      snapshot = { ...snapshot, failed: { ...snapshot.failed, [source]: error ?? 'failed' } };
      console.error(`${name}: FAILED: ${error}`);
    }
  }
  save(FILES.snapshot, snapshot);
  const written = keepFiles(snapshot);
  console.log(`${((Date.now() - NOW) / 1000).toFixed(1)} s; wrote ${[FILES.snapshot, ...written].join(', ')}`);
  if (Object.keys(snapshot.failed).length > 0) {
    process.exitCode = 1;
  }
};

await main();
