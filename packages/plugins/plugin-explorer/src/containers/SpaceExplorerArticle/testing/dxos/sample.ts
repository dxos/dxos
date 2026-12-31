//
// Copyright 2026 DXOS.org
//

// Invented rows in the shape the fetch script writes, for tests and for a page with no snapshot. None of the people,
// addresses and repositories here exist.

import { type Row } from '../mapping.ts';
import { type Snapshot, SOURCES, type Table, type WorkspaceFiles, tableOf, withService } from './snapshot.ts';

const TAKEN = '2026-12-30T09:00:00.000Z';

const all = (...rows: Row[]): Table => tableOf(rows, { limit: 100, total: rows.length });

const REPO = 'examplecorp/orchard';
const repository = { repo: REPO, visibility: 'public' };
const SECRET_REPO = 'examplecorp/cellar';

const hub = {
  account: all(
    {
      identityDid: 'did:halo:SAMPLENIA',
      name: 'Nia Quillon',
      email: 'nia@example.com',
      emailVerified: true,
      plan: 'basic',
      status: 'active',
      createdAt: '2026-01-10T00:00:00.000Z',
      invitationsRemaining: 3,
    },
    {
      identityDid: 'did:halo:SAMPLETOVE',
      name: null,
      email: 'tove@example.com',
      emailVerified: false,
      plan: null,
      status: null,
      createdAt: '2026-02-11T00:00:00.000Z',
      invitationsRemaining: 0,
    },
  ),
  waitlist: all({
    id: 'wait-1',
    email: 'tove@example.com',
    name: null,
    status: 'invited',
    createdAt: '2026-02-01T00:00:00.000Z',
    identityDid: null,
  }),
  plan: all({ name: 'basic', limits: '[]', createdAt: '2026-01-01T00:00:00.000Z' }),
  code: all({
    code: 'sample-1',
    createdAt: '2026-01-02T00:00:00.000Z',
    redeemedByIdentityDid: 'did:halo:SAMPLENIA',
    redeemedAt: '2026-01-10T00:00:00.000Z',
    maxRedemptions: 1,
    redemptionCount: 1,
    revokedAt: null,
    discordUserId: '1001',
  }),
};

const pull = {
  ...repository,
  owner: 'examplecorp',
  repoName: 'orchard',
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
  baseBranch: 'main',
  additions: 10,
  deletions: 2,
  draft: false,
};

const github = {
  members: all(
    { login: 'nia-q', name: 'Nia Q.', createdAt: '2020-01-01T00:00:00Z' },
    { login: 'bram-o', name: 'Bram Osei', createdAt: '2021-01-01T00:00:00Z' },
  ),
  member_emails: all({ login: 'nia-q', email: 'nia@example.com' }, { login: 'bram-o', email: 'bram@example.com' }),
  maintainers: all({ name: 'niaq', email: 'nia@example.com' }),
  teams: all({ id: 'team-1', slug: 'growers', name: 'Growers', description: null, private: false }),
  repos: all(
    {
      fullName: REPO,
      owner: 'examplecorp',
      name: 'orchard',
      description: 'Where the trees are.',
      url: 'https://example.com/orchard',
      visibility: 'public',
      archived: false,
      pushedAt: '2026-12-29T00:00:00.000Z',
      stars: 4,
      language: 'TypeScript',
      defaultBranch: 'main',
    },
    {
      fullName: SECRET_REPO,
      owner: 'examplecorp',
      name: 'cellar',
      description: null,
      url: 'https://example.com/cellar',
      visibility: 'private',
      archived: false,
      pushedAt: '2026-12-01T00:00:00.000Z',
      stars: 0,
      language: null,
      defaultBranch: 'main',
    },
  ),
  pulls: all(
    {
      ...pull,
      number: 7,
      title: 'Prune the old branches',
      url: 'https://example.com/orchard/pull/7',
      state: 'OPEN',
      author: 'bram-o',
      headBranch: 'prune',
      headSha: 'commit-7',
    },
    {
      ...pull,
      number: 8,
      title: 'Plant a row of pears',
      url: 'https://example.com/orchard/pull/8',
      state: 'OPEN',
      draft: true,
      author: 'a-stranger',
      headBranch: 'pears',
      headSha: 'commit-8',
    },
  ),
  issues: all({
    ...repository,
    owner: 'examplecorp',
    repoName: 'orchard',
    number: 5,
    title: 'The gate squeaks',
    url: 'https://example.com/orchard/issues/5',
    state: 'OPEN',
    author: 'a-stranger',
    assignee: 'bram-o',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  }),
  releases: all({
    ...repository,
    tag: 'v1.2.0',
    name: 'v1.2.0',
    notes: 'A good harvest.',
    publishedAt: '2026-12-15T00:00:00.000Z',
    url: 'https://example.com/orchard/releases/v1.2.0',
    prerelease: false,
  }),
  workflows: all({ ...repository, id: '31', name: 'Check', path: '.github/workflows/check.yml', state: 'active' }),
  runs: all({
    ...repository,
    id: '901',
    workflowId: '31',
    title: 'Prune the old branches',
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    commit: 'commit-7',
    branch: 'prune',
    pullNumber: null,
    actor: 'bram-o',
    attempt: 1,
    startedAt: '2026-12-29T00:00:00.000Z',
    url: 'https://example.com/orchard/runs/901',
  }),
  packages: all({ name: '@examplecorp/apple', description: 'An apple.', repo: REPO, latest: '1.2.0' }),
  versions: tableOf(
    [
      { name: '@examplecorp/apple', repo: REPO, version: '1.3.0-main.1', publishedAt: '2026-12-29', distTags: 'main' },
      { name: '@examplecorp/apple', repo: REPO, version: '1.2.0', publishedAt: '2026-12-15', distTags: 'latest' },
      { name: '@examplecorp/apple', repo: REPO, version: '1.1.0', publishedAt: '2026-11-15', distTags: null },
    ],
    { limit: 2, total: 40, of: 'the last 2 of each package' },
  ),
  package_releases: all({ repo: REPO, version: '1.2.0', packages: 1, distTags: 'latest' }),
};

const linear = {
  users: all(
    {
      id: 'lin-nia',
      name: 'Nia Quillon',
      displayName: 'nia',
      email: 'nia@example.com',
      admin: true,
      active: true,
      createdAt: '2022-01-01T00:00:00.000Z',
    },
    {
      id: 'lin-bram',
      name: 'B. Osei',
      displayName: 'bram',
      email: 'bram@example.com',
      admin: false,
      active: true,
      createdAt: '2022-01-01T00:00:00.000Z',
    },
    {
      id: 'lin-ilse',
      name: 'Ilse Varga',
      displayName: 'ilse',
      email: 'ilse@example.com',
      admin: false,
      active: true,
      createdAt: '2023-01-01T00:00:00.000Z',
    },
  ),
  teams: all({ id: 'lin-team', key: 'ORC', name: 'Orchard', description: null, private: false }),
  projects: all({
    id: 'lin-project',
    name: 'Spring planting',
    state: 'started',
    targetDate: '2027-03-01',
    url: 'https://example.com/project',
    leadId: 'lin-ilse',
    teamId: 'lin-team',
  }),
  documents: all({
    id: 'lin-doc',
    title: 'How to graft',
    url: 'https://example.com/doc',
    updatedAt: '2026-12-01T00:00:00.000Z',
    creatorId: 'lin-nia',
    projectId: 'lin-project',
  }),
  issues: all({
    id: 'lin-issue',
    identifier: 'ORC-1',
    title: 'Too many branches',
    url: 'https://example.com/ORC-1',
    priority: 2,
    state: 'In Progress',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z',
    teamId: 'lin-team',
    assigneeId: 'lin-bram',
    creatorId: 'lin-nia',
    projectId: 'lin-project',
  }),
  feedback: all({
    id: 'lin-issue',
    identifier: 'ORC-1',
    teamId: 'lin-team',
    url: 'https://example.com/ORC-1',
    state: 'In Progress',
    createdAt: '2026-12-01T00:00:00.000Z',
    senderId: 'did:halo:SAMPLENIA',
    responseId: 'response-1',
  }),
  attachments: all(
    { issueId: 'lin-issue', teamId: 'lin-team', url: `https://github.com/${REPO}/pull/7` },
    { issueId: 'lin-issue', teamId: 'lin-team', url: 'https://example.com/a-photo' },
  ),
};

const discord = {
  authors: all(
    { id: '1001', username: 'niaq', displayName: 'Nia', bot: false },
    { id: '1002', username: 'tove.k', displayName: 'Tove Kask', bot: false },
    { id: '1003', username: 'scarecrow', displayName: null, bot: true },
  ),
  channels: all(
    { id: '2001', name: 'general', topic: null, visibility: 'public' },
    { id: '2002', name: 'growers-only', topic: null, visibility: 'private' },
  ),
  threads: all({
    id: '3001',
    name: 'Which pears?',
    channelId: '2001',
    ownerId: '1002',
    messageCount: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
    visibility: 'public',
  }),
  messages: tableOf(
    [
      {
        id: '4001',
        channelId: '2001',
        channelName: 'general',
        visibility: 'public',
        threadId: null,
        createdAt: '2026-12-20T00:00:00.000Z',
        text: 'Are the apples ripe?',
        authorId: '1002',
        bot: false,
      },
      {
        id: '4002',
        channelId: '2002',
        channelName: 'growers-only',
        visibility: 'private',
        threadId: null,
        createdAt: '2026-12-21T00:00:00.000Z',
        text: 'They are.',
        authorId: '1001',
        bot: false,
      },
      {
        id: '4003',
        channelId: '2001',
        channelName: 'general',
        visibility: 'public',
        threadId: '3001',
        createdAt: '2026-12-22T00:00:00.000Z',
        text: 'Caw.',
        authorId: '1003',
        bot: true,
      },
    ],
    // The service says how many it gives at once, and not how many there are.
    { limit: 50, of: 'the last 50 of each channel and thread' },
  ),
};

const posthog = {
  persons: all(
    {
      distinctId: 'did:halo:SAMPLENIA',
      identityDid: 'did:halo:SAMPLENIA',
      email: null,
      firstSeen: '2026-01-10T00:00:00.000Z',
      lastSeen: '2026-12-29T00:00:00.000Z',
      events: 42,
    },
    {
      distinctId: 'visitor-1',
      identityDid: null,
      email: null,
      firstSeen: '2026-12-01T00:00:00.000Z',
      lastSeen: null,
      events: 1,
    },
    {
      distinctId: 'did:halo:SAMPLEOLD',
      identityDid: 'did:halo:SAMPLEOLD',
      email: 'ilse@example.com',
      firstSeen: '2026-11-01T00:00:00.000Z',
      lastSeen: null,
      events: 3,
    },
  ),
  // Before she had an identity the application knew her by another id.
  person_ids: all({ distinctId: 'did:halo:SAMPLEOLD', otherId: 'visitor-2', identityDid: null }),
  tickets: all(
    { id: 'ticket-1', number: 1, status: 'new', createdAt: '2026-12-02T00:00:00.000Z', senderId: 'visitor-2' },
    { id: 'ticket-2', number: 2, status: 'new', createdAt: '2026-12-03T00:00:00.000Z', senderId: 'nobody' },
  ),
  survey_responses: all({
    id: 'response-1',
    senderId: 'did:halo:SAMPLENIA',
    createdAt: '2026-12-01T00:00:00.000Z',
  }),
  events: all({ name: 'space.open', description: null, createdAt: '2026-01-01', lastSeenAt: '2026-12-29' }),
  dashboards: all({ id: '51', name: 'Harvest', description: null, pinned: true, createdAt: '2026-01-01' }),
  insights: all({ id: 'ins-1', name: null, description: null, updatedAt: '2026-12-01', dashboardId: '51' }),
};

const EMPTY: Snapshot = { taken: TAKEN, mounts: {}, windows: {}, failed: {} };

/** The files of an invented workspace of the five services. */
export const SAMPLE: WorkspaceFiles = {
  snapshot: [
    { source: SOURCES.hub, tables: hub },
    { source: SOURCES.github, tables: github },
    { source: SOURCES.linear, tables: linear },
    { source: SOURCES.discord, tables: discord },
    { source: SOURCES.posthog, tables: posthog },
  ].reduce<Snapshot>((snapshot, { source, tables }) => withService(snapshot, source, tables), EMPTY),
  // No service says that this account and this user of Discord are one person.
  links: { links: [{ email: 'Tove@example.com', keys: [{ source: SOURCES.discord, id: '1002' }] }] },
  members: {
    groups: {
      'core-team': [
        { source: SOURCES.github, id: 'nia-q' },
        { source: SOURCES.github, id: 'bram-o' },
        { source: SOURCES.linear, id: 'lin-ilse' },
      ],
      'hub-admins': [{ source: SOURCES.github, id: 'nia-q' }],
      'community': [
        { source: SOURCES.discord, id: '1002' },
        { source: SOURCES.discord, id: 'nobody' },
      ],
    },
  },
};
