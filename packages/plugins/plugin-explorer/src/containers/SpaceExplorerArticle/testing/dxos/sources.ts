//
// Copyright 2026 DXOS.org
//

// The rows of a snapshot as the mounts read them: what a mapping cannot say of one row, since it needs another.

import { type MountSource, type Row } from '../mapping.ts';
import { DISCORD_MOUNT, EMAIL_SOURCE, GITHUB_MOUNT, HUB_MOUNT, LINEAR_MOUNT, POSTHOG_MOUNT } from './mounts.ts';
import { type PersonLinks, type Snapshot, SOURCES, normalizeAddress } from './snapshot.ts';

/** The key of a release: the repository and the tag. */
const releaseKey = (repo: Row[string], tag: Row[string]): string | null =>
  repo && tag ? `${String(repo)}@${String(tag)}` : null;

const PULL_URL = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/;

/** The key of the pull request an address leads to; none for any other address. */
export const pullKeyOf = (url: Row[string] | undefined): string | undefined => {
  const found = PULL_URL.exec(String(url ?? ''));
  return found ? `${found[1]}/${found[2]}` : undefined;
};

/** The tables of a service, where a service that gave none has none. */
export const tableReader =
  ({ mounts }: Snapshot) =>
  (source: string, table: string): readonly Row[] =>
    mounts[source]?.[table] ?? [];

/** The authors that are people: a bot writes messages too. */
export const discordPeople = (snapshot: Snapshot): readonly Row[] =>
  tableReader(snapshot)(SOURCES.discord, 'authors').filter(({ bot }) => bot !== true);

/** One row for each key of each person, under a column named by the source of the key. */
const linkRows = ({ links }: PersonLinks): Row[] =>
  links.flatMap(({ email, keys }) => keys.map(({ source, id }) => ({ email: normalizeAddress(email), [source]: id })));

/** The mounts with the rows of a snapshot. */
export const sourcesOf = (snapshot: Snapshot, links: PersonLinks): MountSource[] => {
  const rowsOf = tableReader(snapshot);
  const linked = linkRows(links);

  // The code a person redeemed may name their Discord account.
  const codes = rowsOf(SOURCES.hub, 'code');
  const discordIds = new Map<Row[string], Row[string]>(
    codes.flatMap(({ redeemedByIdentityDid, discordUserId }) =>
      redeemedByIdentityDid && discordUserId ? [[redeemedByIdentityDid, discordUserId]] : [],
    ),
  );
  const accounts = rowsOf(SOURCES.hub, 'account').map((row): Row => ({
    ...row,
    discordUserId: (row.identityDid && discordIds.get(row.identityDid)) || null,
  }));

  const pulls = rowsOf(SOURCES.github, 'pulls').map((row): Row => ({
    ...row,
    state: row.draft === true && row.state === 'OPEN' ? 'DRAFT' : row.state,
  }));
  // Actions names the pull request of few of its runs, and always the commit and the branch.
  const byCommit = new Map(pulls.map((row) => [`${row.repo} ${row.headSha}`, row.number]));
  const byBranch = new Map(
    // The newest is last, so that it is the one a branch used twice leads to.
    pulls.map((row) => [`${row.repo} ${row.headBranch}`, row.number] as const).reverse(),
  );
  const runs = rowsOf(SOURCES.github, 'runs').map((row) => ({
    ...row,
    pullNumber:
      row.pullNumber ?? byCommit.get(`${row.repo} ${row.commit}`) ?? byBranch.get(`${row.repo} ${row.branch}`) ?? null,
  }));
  const releases = rowsOf(SOURCES.github, 'releases').map((row) => ({
    ...row,
    releaseKey: releaseKey(row.repo, row.tag),
  }));
  const released = new Set(releases.map((row) => row.releaseKey));
  const versioned = (row: Row) => ({
    ...row,
    releaseKey: releaseKey(row.repo, row.version ? `v${row.version}` : null),
  });

  const users = rowsOf(SOURCES.linear, 'users');
  const issues = new Set(rowsOf(SOURCES.linear, 'issues').map(({ id }) => id));
  const attachments = rowsOf(SOURCES.linear, 'attachments').flatMap(({ url, ...row }) => {
    const pullKey = pullKeyOf(url);
    // A row of an issue that is not in the window would make an issue of nothing else.
    return pullKey && issues.has(row.issueId) ? [{ ...row, pullKey }] : [];
  });

  // PostHog knows whoever opened the application, and here only those are people that another service knows as well.
  const known = new Set(
    [
      ...[...accounts, ...rowsOf(SOURCES.github, 'member_emails'), ...rowsOf(SOURCES.github, 'maintainers'), ...users]
        .filter(({ email }) => email)
        .map(({ email }) => [EMAIL_SOURCE, email]),
      ...accounts.map(({ identityDid }) => [SOURCES.hub, identityDid]),
      ...linked.flatMap((row) => Object.entries(row)),
    ].map((key) => key.join(' ')),
  );
  const persons = rowsOf(SOURCES.posthog, 'persons').filter((row) =>
    [
      [SOURCES.posthog, row.distinctId],
      [SOURCES.hub, row.identityDid],
      [EMAIL_SOURCE, row.email],
    ].some(([source, id]) => id && known.has(`${source} ${id}`)),
  );

  return [
    {
      mount: HUB_MOUNT,
      tables: {
        account: accounts,
        links: linked,
        plan: rowsOf(SOURCES.hub, 'plan'),
        code: codes,
        waitlist: rowsOf(SOURCES.hub, 'waitlist').map((row) => ({ ...row, label: row.name ?? row.email ?? row.id })),
      },
    },
    {
      mount: GITHUB_MOUNT,
      tables: {
        ...snapshot.mounts[SOURCES.github],
        pulls,
        runs,
        releases,
        versions: rowsOf(SOURCES.github, 'versions').map(versioned),
        package_releases: rowsOf(SOURCES.github, 'package_releases')
          .map(versioned)
          // A facet of a release that is not in the window would make a release of nothing else.
          .filter((row) => released.has(row.releaseKey)),
      },
    },
    { mount: LINEAR_MOUNT, tables: { ...snapshot.mounts[SOURCES.linear], attached_pulls: attachments } },
    {
      mount: DISCORD_MOUNT,
      tables: {
        ...snapshot.mounts[SOURCES.discord],
        authors: discordPeople(snapshot).map((row) => ({ ...row, called: row.displayName ?? row.username })),
      },
    },
    {
      mount: POSTHOG_MOUNT,
      tables: {
        ...snapshot.mounts[SOURCES.posthog],
        persons,
        insights: rowsOf(SOURCES.posthog, 'insights').map((row) => ({
          ...row,
          label: row.name ?? `Insight ${row.id}`,
        })),
      },
    },
  ];
};
