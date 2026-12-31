//
// Copyright 2026 DXOS.org
//

// The rows of a snapshot as the mounts read them: what a mapping cannot say of one row, since it needs another.

import { type MountSource, type Row } from '../mapping.ts';
import { linkRows } from './links.ts';
import { DISCORD_MOUNT, EMAIL_SOURCE, GITHUB_MOUNT, HUB_MOUNT, LINEAR_MOUNT, POSTHOG_MOUNT } from './mounts.ts';
import { type PersonLinks, type Snapshot, SOURCES } from './snapshot.ts';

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

/** The mounts with the rows of a snapshot. */
export const sourcesOf = (snapshot: Snapshot, links: PersonLinks): MountSource[] => {
  const rowsOf = tableReader(snapshot);
  const linked = linkRows(links);

  // The code a person redeemed may name their Discord account.
  const codes = rowsOf(SOURCES.hub, 'code');
  const byUsername = new Map(discordPeople(snapshot).map(({ username, id }) => [username, id]));
  const discordIds = new Map<Row[string], Row[string]>(
    codes.flatMap(({ redeemedByIdentityDid, discordUserId, discordUsername }) => {
      const id = discordUserId ?? (discordUsername && byUsername.get(discordUsername));
      return redeemedByIdentityDid && id ? [[redeemedByIdentityDid, id]] : [];
    }),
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

  // The mapping of a key names one source, and a sender is known by a DID or by an id of PostHog alone.
  const sentBy = (row: Row): Row => {
    const isDid = String(row.senderId ?? '').startsWith('did:');
    return { ...row, senderDid: isDid ? row.senderId : null, senderId: isDid ? null : row.senderId };
  };
  const feedback = rowsOf(SOURCES.linear, 'feedback').map(sentBy);
  const tickets = rowsOf(SOURCES.posthog, 'tickets').map(sentBy);
  const responses = rowsOf(SOURCES.posthog, 'survey_responses').map(sentBy);

  // PostHog knows whoever opened the application, and here only those are people that another service knows as well or
  // that sent feedback.
  const waitlist = rowsOf(SOURCES.hub, 'waitlist');
  const addressed = [
    ...accounts,
    ...rowsOf(SOURCES.github, 'member_emails'),
    ...rowsOf(SOURCES.github, 'maintainers'),
    ...users,
    ...linked,
  ];
  const known = new Set(
    [
      ...[...addressed, ...waitlist].filter(({ email }) => email).map(({ email }) => [EMAIL_SOURCE, email]),
      ...accounts.map(({ identityDid }) => [SOURCES.hub, identityDid]),
      ...linked.flatMap((row) => Object.entries(row)),
      ...[...feedback, ...tickets, ...responses].flatMap(({ senderDid, senderId }) => [
        [SOURCES.hub, senderDid],
        [SOURCES.posthog, senderId],
      ]),
    ].map((key) => key.join(' ')),
  );
  // One person may have used the application under several ids.
  const personIds = Map.groupBy(rowsOf(SOURCES.posthog, 'person_ids'), ({ distinctId }) => distinctId);
  const persons = rowsOf(SOURCES.posthog, 'persons').filter((row) =>
    [
      [SOURCES.posthog, row.distinctId],
      [SOURCES.hub, row.identityDid],
      [EMAIL_SOURCE, row.email],
      ...(personIds.get(row.distinctId) ?? []).flatMap(({ otherId, identityDid }) => [
        [SOURCES.posthog, otherId],
        [SOURCES.hub, identityDid],
      ]),
    ].some(([source, id]) => id && known.has(`${source} ${id}`)),
  );

  // Whoever only waits is an entry and no person, so that the graph is not mostly people with nothing but a place.
  const addresses = new Set([...addressed, ...persons].flatMap(({ email }) => email ?? []));

  return [
    {
      mount: HUB_MOUNT,
      tables: {
        account: accounts,
        links: linked,
        plan: rowsOf(SOURCES.hub, 'plan'),
        code: codes,
        waitlisted: waitlist.filter(({ email }) => email && addresses.has(email)),
        waitlist: waitlist.map((row) => ({ ...row, label: row.name ?? row.email ?? row.id })),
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
    { mount: LINEAR_MOUNT, tables: { ...snapshot.mounts[SOURCES.linear], attached_pulls: attachments, feedback } },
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
        person_ids: persons.flatMap(({ distinctId }) => personIds.get(distinctId) ?? []),
        tickets,
        survey_responses: responses,
        insights: rowsOf(SOURCES.posthog, 'insights').map((row) => ({
          ...row,
          label: row.name ?? `Insight ${row.id}`,
        })),
      },
    },
  ];
};
