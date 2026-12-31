//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import { Channel, Message, Person, PullRequest, Repo, Task } from '@dxos/types';

import { type FieldMapping, type KeyMapping, type Mount } from '../mapping.ts';
import { SOURCES } from './snapshot.ts';
import {
  AuthoredBy,
  Dashboard,
  DiscordUser,
  Document,
  EventDefinition,
  Feedback,
  GithubAccount,
  HubAccount,
  HubWaitlist,
  ImplementedBy,
  Insight,
  InvitationCode,
  LinearUser,
  NpmRelease,
  OpenedBy,
  Package,
  PackageVersion,
  Plan,
  PosthogPerson,
  Project,
  Release,
  Team,
  Thread,
  WaitlistEntry,
  Workflow,
  WorkflowRun,
} from './types.ts';

/** The key source of npm, which the GitHub mount feeds. */
export const NPM_SOURCE = 'npmjs.com';

/** The key source of an address, which any system may know a person by. */
export const EMAIL_SOURCE = 'email';

/** What the hub knows of a person that is personal: the address, and with it the `email` key of every mount. */
export const HUB_ACCOUNTS = 'hub:accounts';

const PERSON = Type.getTypename(Person.Person);
const REPO = Type.getTypename(Repo.Repo);
const PULL_REQUEST = Type.getTypename(PullRequest.PullRequest);
const TASK = Type.getTypename(Task.Task);
const CHANNEL = Type.getTypename(Channel.Channel);
const TEAM = Type.getTypename(Team);
const PROJECT = Type.getTypename(Project);
const FEEDBACK = Type.getTypename(Feedback);

const column = (field: string, name: string = field): FieldMapping => ({ kind: 'column', field, column: name });

/** A column of a facet that is split out of the row of a person. */
const facetColumn = (facet: string, field: string, name: string = field): FieldMapping => ({
  kind: 'column',
  field,
  column: name,
  facet,
});

/** A ref that is left out where the other object is not in the window, which is no error. */
const ref = (field: string, columns: readonly string[], target: string, source: string): FieldMapping => ({
  kind: 'ref',
  field,
  columns,
  target,
  source,
  optional: true,
});

/** An address joins the rows of a person whoever reads, and is shown to those alone who read the hub account. */
const EMAIL: KeyMapping = { source: EMAIL_SOURCE, columns: ['email'], resource: HUB_ACCOUNTS };

const { hub: HUB, github: GITHUB, linear: LINEAR, discord: DISCORD, posthog: POSTHOG } = SOURCES;

/** The user records of DXOS. The first tag, since it is the record of who a person is. */
export const HUB_MOUNT: Mount = {
  name: 'hub',
  label: 'Hub',
  tag: 1,
  source: HUB,
  icon: 'ph--identification-card--regular',
  credential: 'hub-key',
  types: [
    {
      typename: PERSON,
      table: 'account',
      keys: [
        { source: HUB, columns: ['identityDid'] },
        EMAIL,
        { source: DISCORD, columns: ['discordUserId'], resource: HUB_ACCOUNTS },
      ],
      resource: 'hub:people',
      facetResources: { [HubAccount.id]: HUB_ACCOUNTS },
      writable: false,
      fields: [
        column('fullName', 'name'),
        ...['email', 'emailVerified', 'plan', 'status', 'createdAt', 'invitationsRemaining'].map((name) =>
          facetColumn(HubAccount.id, name),
        ),
      ],
    },
    {
      // Keys that no service gives, suggested by a name or noted by hand.
      typename: PERSON,
      table: 'links',
      keys: [
        EMAIL,
        ...[HUB, GITHUB, LINEAR, DISCORD, NPM_SOURCE, POSTHOG].map((source) => ({ source, columns: [source] })),
      ],
      // That two accounts are one person is as personal as the address that joins them.
      resource: HUB_ACCOUNTS,
      writable: false,
      fields: [],
    },
    {
      typename: Type.getTypename(WaitlistEntry),
      table: 'waitlist',
      keys: [{ source: HUB, columns: ['id'] }],
      resource: 'hub:waitlist',
      writable: false,
      fields: [
        column('name', 'label'),
        column('status'),
        column('createdAt'),
        ref('person', ['email'], PERSON, EMAIL_SOURCE),
      ],
    },
    {
      typename: Type.getTypename(Plan),
      table: 'plan',
      keys: [{ source: HUB, columns: ['name'] }],
      resource: 'hub:plans',
      writable: false,
      fields: [column('name'), column('limits'), column('createdAt')],
    },
    {
      typename: Type.getTypename(InvitationCode),
      table: 'code',
      keys: [{ source: HUB, columns: ['code'] }],
      resource: 'hub:codes',
      writable: false,
      fields: [
        column('name', 'code'),
        column('createdAt'),
        column('redeemedAt'),
        column('revokedAt'),
        column('maxRedemptions'),
        column('redemptionCount'),
        ref('redeemedBy', ['redeemedByIdentityDid'], PERSON, HUB),
      ],
    },
  ],
  facets: [
    {
      facet: HubWaitlist.id,
      of: PERSON,
      table: 'waitlisted',
      keys: [EMAIL],
      resource: 'hub:waitlist',
      writable: false,
      fields: [column('status'), column('createdAt')],
    },
  ],
};

const PULL_STATE = { OPEN: 'open', DRAFT: 'draft', MERGED: 'merged', CLOSED: 'closed' };
const ISSUE_STATE = { OPEN: 'todo', CLOSED: 'done' };

/** The keys of a repository, by the column that names it. */
const repository = ref('repository', ['repo'], REPO, GITHUB);

/** The organization on GitHub, with Actions and npm. */
export const GITHUB_MOUNT: Mount = {
  name: 'github',
  label: 'GitHub',
  tag: 2,
  source: GITHUB,
  icon: 'ph--github-logo--regular',
  credential: 'github-cli',
  types: [
    {
      typename: PERSON,
      table: 'members',
      keys: [{ source: GITHUB, columns: ['login'] }],
      resource: 'github:org',
      writable: false,
      fields: [
        column('fullName', 'name'),
        ...['login', 'name', 'createdAt'].map((name) => facetColumn(GithubAccount.id, name)),
      ],
    },
    {
      // The addresses a member commits with, which the member's own row does not have.
      typename: PERSON,
      table: 'member_emails',
      keys: [{ source: GITHUB, columns: ['login'] }, EMAIL],
      resource: 'github:org',
      writable: false,
      fields: [],
    },
    {
      typename: PERSON,
      table: 'maintainers',
      keys: [{ source: NPM_SOURCE, columns: ['name'] }, EMAIL],
      resource: 'github:org',
      writable: false,
      fields: [],
    },
    {
      typename: TEAM,
      table: 'teams',
      keys: [{ source: GITHUB, columns: ['id'] }],
      resource: 'github:org',
      writable: false,
      fields: [column('name'), column('description'), column('private')],
    },
    {
      typename: REPO,
      table: 'repos',
      keys: [{ source: GITHUB, columns: ['fullName'] }],
      resource: 'github:repos:{visibility}',
      writable: false,
      fields: ['name', 'owner', 'url', 'description', 'language', 'stars', 'defaultBranch'].map((name) => column(name)),
    },
    {
      typename: PULL_REQUEST,
      table: 'pulls',
      keys: [{ source: GITHUB, columns: ['repo', 'number'] }],
      resource: 'github:repos:{visibility}',
      writable: true,
      fields: [
        column('title'),
        column('owner'),
        column('repo', 'repoName'),
        ...['number', 'url', 'author', 'baseBranch', 'headBranch', 'additions', 'deletions'].map((name) =>
          column(name),
        ),
        column('createdAt'),
        column('updatedAt'),
        column('headSha'),
        { kind: 'enum', field: 'state', column: 'state', values: PULL_STATE },
        repository,
      ],
      relations: [{ typename: Type.getTypename(AuthoredBy), columns: ['author'], target: PERSON, source: GITHUB }],
    },
    {
      typename: TASK,
      table: 'issues',
      keys: [{ source: GITHUB, columns: ['repo', 'number'] }],
      resource: 'github:repos:{visibility}',
      writable: true,
      fields: [
        { kind: 'template', field: 'title', template: '#{number} {title}' },
        { kind: 'enum', field: 'status', column: 'state', values: ISSUE_STATE },
        ref('assignee.contact', ['assignee'], PERSON, GITHUB),
      ],
      relations: [{ typename: Type.getTypename(OpenedBy), columns: ['author'], target: PERSON, source: GITHUB }],
    },
    {
      typename: Type.getTypename(Release),
      table: 'releases',
      keys: [{ source: GITHUB, columns: ['releaseKey'] }],
      resource: 'github:repos:{visibility}',
      writable: false,
      fields: [...['tag', 'name', 'notes', 'publishedAt', 'prerelease', 'url'].map((name) => column(name)), repository],
    },
    {
      typename: Type.getTypename(Workflow),
      table: 'workflows',
      keys: [{ source: GITHUB, columns: ['id'] }],
      resource: 'github:repos:{visibility}',
      writable: false,
      fields: [column('name'), column('path'), column('state'), repository],
    },
    {
      typename: Type.getTypename(WorkflowRun),
      table: 'runs',
      keys: [{ source: GITHUB, columns: ['id'] }],
      resource: 'github:repos:{visibility}',
      writable: true,
      fields: [
        ...['title', 'event', 'status', 'conclusion', 'commit', 'branch', 'attempt', 'startedAt', 'url'].map((name) =>
          column(name),
        ),
        ref('workflow', ['workflowId'], Type.getTypename(Workflow), GITHUB),
        ref('pullRequest', ['repo', 'pullNumber'], PULL_REQUEST, GITHUB),
        ref('startedBy', ['actor'], PERSON, GITHUB),
      ],
    },
    {
      typename: Type.getTypename(Package),
      table: 'packages',
      keys: [{ source: NPM_SOURCE, columns: ['name'] }],
      resource: 'github:npm',
      writable: false,
      fields: [column('name'), column('description'), column('latest'), repository],
    },
    {
      typename: Type.getTypename(PackageVersion),
      table: 'versions',
      keys: [{ source: NPM_SOURCE, columns: ['name', 'version'] }],
      resource: 'github:npm',
      writable: false,
      fields: [
        { kind: 'template', field: 'name', template: '{name}@{version}' },
        column('version'),
        column('publishedAt'),
        column('distTags'),
        {
          kind: 'ref',
          field: 'package',
          columns: ['name'],
          target: Type.getTypename(Package),
          source: NPM_SOURCE,
        },
        ref('release', ['releaseKey'], Type.getTypename(Release), GITHUB),
      ],
    },
  ],
  facets: [
    {
      facet: NpmRelease.id,
      of: Type.getTypename(Release),
      table: 'package_releases',
      keys: [{ source: GITHUB, columns: ['releaseKey'] }],
      resource: 'github:npm',
      writable: false,
      fields: [column('version'), column('packages'), column('distTags')],
    },
  ],
};

const LINEAR_STATUS = {
  'Backlog': 'backlog',
  'Todo': 'todo',
  'In Progress': 'started',
  'In Review': 'review',
  'Done': 'done',
  'Canceled': 'cancelled',
  'Duplicate': 'duplicate',
};

/** Linear's codes, of which 0 is no priority. */
const LINEAR_PRIORITY = { 1: 'urgent', 2: 'high', 3: 'medium', 4: 'low' };

/** The issue tracker. */
export const LINEAR_MOUNT: Mount = {
  name: 'linear',
  label: 'Linear',
  tag: 3,
  source: LINEAR,
  icon: 'ph--kanban--regular',
  credential: 'linear-key',
  types: [
    {
      typename: PERSON,
      table: 'users',
      // The tracker knows the account on GitHub of a user who connected it.
      keys: [{ source: LINEAR, columns: ['id'] }, EMAIL, { source: GITHUB, columns: ['githubLogin'] }],
      resource: 'linear:users',
      writable: false,
      fields: [
        column('fullName', 'name'),
        ...['displayName', 'admin', 'active', 'createdAt'].map((name) => facetColumn(LinearUser.id, name)),
      ],
    },
    {
      typename: TEAM,
      table: 'teams',
      keys: [{ source: LINEAR, columns: ['id'] }],
      resource: 'linear:team:{id}',
      writable: false,
      fields: [column('name'), column('key'), column('description'), column('private')],
    },
    {
      typename: PROJECT,
      table: 'projects',
      keys: [{ source: LINEAR, columns: ['id'] }],
      resource: 'linear:projects',
      writable: false,
      fields: [
        column('name'),
        column('state'),
        column('targetDate'),
        column('url'),
        ref('team', ['teamId'], TEAM, LINEAR),
        ref('lead', ['leadId'], PERSON, LINEAR),
      ],
    },
    {
      typename: TASK,
      table: 'issues',
      keys: [{ source: LINEAR, columns: ['id'] }],
      resource: 'linear:team:{teamId}',
      writable: true,
      fields: [
        { kind: 'template', field: 'title', template: '{identifier} {title}' },
        { kind: 'enum', field: 'status', column: 'state', values: LINEAR_STATUS },
        { kind: 'enum', field: 'priority', column: 'priority', values: LINEAR_PRIORITY },
        ref('assignee.contact', ['assigneeId'], PERSON, LINEAR),
      ],
      relations: [{ typename: Type.getTypename(OpenedBy), columns: ['creatorId'], target: PERSON, source: LINEAR }],
    },
    {
      // An issue that was made of feedback, which PostHog may have as the response to a survey.
      typename: FEEDBACK,
      table: 'feedback',
      keys: [
        { source: LINEAR, columns: ['id'] },
        { source: POSTHOG, columns: ['responseId'] },
      ],
      resource: 'linear:team:{teamId}',
      writable: false,
      fields: [
        { kind: 'template', field: 'name', template: 'Feedback {identifier}' },
        { kind: 'const', field: 'channel', value: 'issue' },
        column('status', 'state'),
        column('sentAt', 'createdAt'),
        column('url'),
        ref('sender', ['senderDid'], PERSON, HUB),
        ref('sender', ['senderId'], PERSON, POSTHOG),
        ref('issue', ['id'], TASK, LINEAR),
      ],
    },
    {
      // One row for each pull request attached to an issue, which adds a relation to the issue and no field.
      typename: TASK,
      table: 'attached_pulls',
      keys: [{ source: LINEAR, columns: ['issueId'] }],
      resource: 'linear:team:{teamId}',
      writable: false,
      fields: [],
      relations: [
        { typename: Type.getTypename(ImplementedBy), columns: ['pullKey'], target: PULL_REQUEST, source: GITHUB },
      ],
    },
    {
      typename: Type.getTypename(Document),
      table: 'documents',
      keys: [{ source: LINEAR, columns: ['id'] }],
      resource: 'linear:projects',
      writable: false,
      fields: [
        column('title'),
        column('url'),
        column('updatedAt'),
        ref('project', ['projectId'], PROJECT, LINEAR),
        ref('creator', ['creatorId'], PERSON, LINEAR),
      ],
    },
  ],
};

/** The Discord server. */
export const DISCORD_MOUNT: Mount = {
  name: 'discord',
  label: 'Discord',
  tag: 4,
  source: DISCORD,
  icon: 'ph--discord-logo--regular',
  credential: 'discord-bot',
  types: [
    {
      typename: PERSON,
      table: 'authors',
      keys: [{ source: DISCORD, columns: ['id'] }],
      resource: 'discord:users',
      writable: false,
      fields: [
        column('fullName', 'called'),
        facetColumn(DiscordUser.id, 'handle', 'username'),
        facetColumn(DiscordUser.id, 'displayName'),
      ],
    },
    {
      typename: CHANNEL,
      table: 'channels',
      keys: [{ source: DISCORD, columns: ['id'] }],
      resource: 'discord:channels:{visibility}',
      writable: false,
      fields: [column('name')],
    },
    {
      typename: Type.getTypename(Thread),
      table: 'threads',
      keys: [{ source: DISCORD, columns: ['id'] }],
      resource: 'discord:channels:{visibility}',
      writable: false,
      fields: [
        column('name'),
        column('messageCount'),
        column('createdAt'),
        ref('channel', ['channelId'], CHANNEL, DISCORD),
        ref('owner', ['ownerId'], PERSON, DISCORD),
      ],
    },
    {
      typename: Type.getTypename(Message.Message),
      table: 'messages',
      keys: [{ source: DISCORD, columns: ['id'] }],
      resource: 'discord:channels:{visibility}',
      writable: false,
      fields: [
        column('created', 'createdAt'),
        ref('sender.contact', ['authorId'], PERSON, DISCORD),
        // The sender of a message has to be there, and a bot is no person to refer to.
        { kind: 'const', field: 'sender.role', value: 'user' },
        { kind: 'const', field: 'blocks.0._tag', value: 'text' },
        column('blocks.0.text', 'text'),
        column('threadId'),
        // A message has no title of its own, and the type names no channel, so a card reads both from here.
        column('properties.subject', 'text'),
        { kind: 'template', field: 'properties.channel', template: '#{channelName}' },
      ],
    },
  ],
};

/** What the application reports of its use. */
export const POSTHOG_MOUNT: Mount = {
  name: 'posthog',
  label: 'PostHog',
  tag: 5,
  source: POSTHOG,
  icon: 'ph--chart-line-up--regular',
  credential: 'posthog-key',
  types: [
    {
      typename: Type.getTypename(EventDefinition),
      table: 'events',
      keys: [{ source: POSTHOG, columns: ['name'] }],
      resource: 'posthog:project',
      writable: false,
      fields: [column('name'), column('description'), column('createdAt'), column('lastSeenAt')],
    },
    {
      typename: Type.getTypename(Dashboard),
      table: 'dashboards',
      keys: [{ source: POSTHOG, columns: ['id'] }],
      resource: 'posthog:project',
      writable: false,
      fields: [column('name'), column('description'), column('pinned'), column('createdAt')],
    },
    {
      typename: Type.getTypename(Insight),
      table: 'insights',
      keys: [{ source: POSTHOG, columns: ['id'] }],
      resource: 'posthog:project',
      writable: false,
      fields: [
        column('name', 'label'),
        column('description'),
        column('updatedAt'),
        ref('dashboard', ['dashboardId'], Type.getTypename(Dashboard), POSTHOG),
      ],
    },
    {
      // Every id a person used the application under; that of an identity is the DID the hub has as well.
      typename: PERSON,
      table: 'person_ids',
      keys: [
        { source: POSTHOG, columns: ['distinctId'] },
        { source: POSTHOG, columns: ['otherId'] },
        { source: HUB, columns: ['identityDid'] },
      ],
      resource: 'posthog:persons',
      writable: false,
      fields: [],
    },
    {
      typename: FEEDBACK,
      table: 'tickets',
      keys: [{ source: POSTHOG, columns: ['id'] }],
      resource: 'posthog:feedback',
      writable: false,
      fields: [
        { kind: 'template', field: 'name', template: 'Ticket {number}' },
        { kind: 'const', field: 'channel', value: 'support ticket' },
        column('status'),
        column('sentAt', 'createdAt'),
        ref('sender', ['senderDid'], PERSON, HUB),
        ref('sender', ['senderId'], PERSON, POSTHOG),
      ],
    },
    {
      typename: FEEDBACK,
      table: 'survey_responses',
      keys: [{ source: POSTHOG, columns: ['id'] }],
      resource: 'posthog:feedback',
      writable: false,
      fields: [
        { kind: 'template', field: 'name', template: 'Survey response {createdAt}' },
        { kind: 'const', field: 'channel', value: 'survey' },
        column('sentAt', 'createdAt'),
        ref('sender', ['senderDid'], PERSON, HUB),
        ref('sender', ['senderId'], PERSON, POSTHOG),
      ],
    },
  ],
  facets: [
    {
      facet: PosthogPerson.id,
      of: PERSON,
      table: 'persons',
      keys: [{ source: POSTHOG, columns: ['distinctId'] }, { source: HUB, columns: ['identityDid'] }, EMAIL],
      resource: 'posthog:persons',
      writable: false,
      fields: [column('events'), column('firstSeen'), column('lastSeen')],
    },
  ],
};

export const MOUNTS: readonly Mount[] = [HUB_MOUNT, GITHUB_MOUNT, LINEAR_MOUNT, DISCORD_MOUNT, POSTHOG_MOUNT];
