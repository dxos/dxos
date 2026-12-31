//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import {
  CRM_COMPANIES,
  CRM_CONTACTS,
  CRM_DEALS,
  CRM_NOTES,
  CRM_PIPELINES,
  CRM_USERS,
  DIRECTORY_PEOPLE,
  DIRECTORY_TEAMS,
  GITHUB_ISSUES,
  GITHUB_ORGS,
  GITHUB_PULL_REQUESTS,
  GITHUB_REPOSITORIES,
  GITHUB_USERS,
  LINEAR_ISSUES,
  LINEAR_PROJECTS,
  LINEAR_TEAMS,
  LINEAR_USERS,
  SLACK_CHANNELS,
  SLACK_MESSAGES,
  SLACK_USERS,
} from './data.ts';
import { type FieldMapping, type Mount, type MountSource } from './mapping.ts';
import {
  AuthoredBy,
  Compensation,
  Contact,
  CrmUser,
  Deal,
  GithubAccount,
  LinearUser,
  Note,
  Pipeline,
  Project,
  SlackProfile,
  Team,
} from './types.ts';

// Key sources are the forward domain of the system that issued the id.
export const DIRECTORY_SOURCE = 'directory.alienlabs.io';
export const GITHUB_SOURCE = 'github.com';
export const LINEAR_SOURCE = 'linear.app';
export const SLACK_SOURCE = 'slack.com';
export const CRM_SOURCE = 'crm.alienlabs.io';

const PERSON = Type.getTypename(Person.Person);
const TEAM = Type.getTypename(Team);
const ORGANIZATION = Type.getTypename(Organization.Organization);
const REPO = Type.getTypename(Repo.Repo);
const TASK = Type.getTypename(Task.Task);
const PIPELINE = Type.getTypename(Pipeline);
const DEAL = Type.getTypename(Deal);

/** A column read into the field of the same name, unless another is given. */
const column = (field: string, name: string = field): FieldMapping => ({ kind: 'column', field, column: name });

/** The staff directory. It alone knows which account of each other system is whose. */
export const DIRECTORY_MOUNT: Mount = {
  name: 'directory',
  label: 'Directory',
  tag: 1,
  source: DIRECTORY_SOURCE,
  icon: 'ph--identification-card--regular',
  credential: 'directory-db',
  types: [
    {
      typename: TEAM,
      table: 'teams',
      keys: [{ source: DIRECTORY_SOURCE, columns: ['id'] }],
      resource: 'directory:staff',
      writable: false,
      fields: [column('name'), column('description')],
    },
    {
      typename: PERSON,
      table: 'people',
      keys: [
        { source: DIRECTORY_SOURCE, columns: ['id'] },
        { source: GITHUB_SOURCE, columns: ['githubLogin'] },
        { source: SLACK_SOURCE, columns: ['slackId'] },
        { source: LINEAR_SOURCE, columns: ['linearId'] },
        { source: CRM_SOURCE, columns: ['crmId'] },
      ],
      resource: 'directory:staff',
      facetResources: { [Compensation.id]: 'directory:hr' },
      writable: false,
      fields: [
        column('fullName'),
        column('jobTitle', 'title'),
        column('department', 'teamName'),
        { kind: 'const', field: 'emails.0.label', value: 'work' },
        column('emails.0.value', 'email'),
        { kind: 'const', field: 'fields.0.label', value: 'Office' },
        column('fields.0.value', 'location'),
        { kind: 'const', field: 'fields.1.label', value: 'Started' },
        column('fields.1.value', 'startedOn'),
        { kind: 'column', field: 'band', column: 'band', facet: Compensation.id, writable: true },
        { kind: 'column', field: 'baseSalary', column: 'baseSalary', facet: Compensation.id, writable: true },
        { kind: 'column', field: 'currency', column: 'currency', facet: Compensation.id, writable: true },
        { kind: 'column', field: 'equity', column: 'equity', facet: Compensation.id, writable: true },
      ],
    },
  ],
};

const GITHUB_STATUS = { open: 'todo', closed: 'done' };

/** GitHub, mounted read-only. Its users are a facet of the people the directory names. */
export const GITHUB_MOUNT: Mount = {
  name: 'github',
  label: 'GitHub',
  tag: 2,
  source: GITHUB_SOURCE,
  icon: 'ph--github-logo--regular',
  credential: 'github-app',
  types: [
    {
      typename: ORGANIZATION,
      table: 'orgs',
      keys: [{ source: GITHUB_SOURCE, columns: ['login'] }],
      resource: 'github:org:{login}',
      writable: false,
      fields: [
        column('name'),
        column('description'),
        { kind: 'template', field: 'website', template: 'https://github.com/{login}' },
      ],
    },
    {
      typename: REPO,
      table: 'repositories',
      keys: [{ source: GITHUB_SOURCE, columns: ['id'] }],
      resource: 'github:repo:{id}',
      writable: false,
      fields: [
        column('name'),
        column('owner', 'orgLogin'),
        { kind: 'template', field: 'url', template: 'https://github.com/{orgLogin}/{name}' },
        column('description'),
        column('language'),
        {
          kind: 'ref',
          field: 'organization',
          columns: ['orgLogin'],
          target: ORGANIZATION,
          source: GITHUB_SOURCE,
          optional: true,
        },
      ],
    },
    {
      typename: TASK,
      table: 'issues',
      keys: [{ source: GITHUB_SOURCE, columns: ['repoId', 'number'] }],
      resource: 'github:repo:{repoId}',
      writable: false,
      fields: [
        column('title'),
        column('description', 'body'),
        { kind: 'enum', field: 'status', column: 'state', values: GITHUB_STATUS },
        {
          kind: 'ref',
          field: 'assignee.contact',
          columns: ['assigneeLogin'],
          target: PERSON,
          source: GITHUB_SOURCE,
          optional: true,
        },
      ],
    },
    {
      typename: Type.getTypename(PullRequest.PullRequest),
      table: 'pull_requests',
      keys: [{ source: GITHUB_SOURCE, columns: ['id'] }],
      resource: 'github:repo:{repoId}',
      writable: false,
      fields: [
        column('owner', 'orgLogin'),
        column('repo', 'repoName'),
        column('number'),
        column('title'),
        column('state'),
        column('author', 'authorLogin'),
        column('description', 'body'),
        { kind: 'ref', field: 'repository', columns: ['repoId'], target: REPO, source: GITHUB_SOURCE, optional: true },
        {
          kind: 'ref',
          field: 'closes.0',
          columns: ['repoId', 'closesIssueNumber'],
          target: TASK,
          source: GITHUB_SOURCE,
          optional: true,
        },
      ],
      relations: [
        { typename: Type.getTypename(AuthoredBy), columns: ['authorLogin'], target: PERSON, source: GITHUB_SOURCE },
      ],
    },
  ],
  facets: [
    {
      facet: GithubAccount.id,
      of: PERSON,
      table: 'users',
      keys: [{ source: GITHUB_SOURCE, columns: ['login'] }],
      resource: 'github:users',
      writable: false,
      fields: [column('login'), column('name'), column('avatarUrl')],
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
};

/** Linear's codes, of which 0 is no priority. */
const LINEAR_PRIORITY = { 1: 'urgent', 2: 'high', 3: 'medium', 4: 'low' };

/** Linear, whose issues take writes. */
export const LINEAR_MOUNT: Mount = {
  name: 'linear',
  label: 'Linear',
  tag: 3,
  source: LINEAR_SOURCE,
  icon: 'ph--kanban--regular',
  credential: 'linear-key',
  types: [
    {
      typename: TEAM,
      table: 'teams',
      keys: [{ source: LINEAR_SOURCE, columns: ['id'] }],
      resource: 'linear:team:{id}',
      writable: false,
      fields: [column('name'), column('key'), column('private')],
    },
    {
      typename: Type.getTypename(Project),
      table: 'projects',
      keys: [{ source: LINEAR_SOURCE, columns: ['id'] }],
      resource: 'linear:team:{teamId}',
      writable: true,
      fields: [
        column('name'),
        column('state'),
        column('targetDate'),
        column('customerDomain'),
        { kind: 'ref', field: 'team', columns: ['teamId'], target: TEAM, source: LINEAR_SOURCE },
        { kind: 'ref', field: 'lead', columns: ['leadId'], target: PERSON, source: LINEAR_SOURCE },
      ],
    },
    {
      typename: TASK,
      table: 'issues',
      keys: [{ source: LINEAR_SOURCE, columns: ['id'] }],
      resource: 'linear:team:{teamId}',
      writable: true,
      fields: [
        { kind: 'template', field: 'title', template: '{identifier} {title}' },
        { kind: 'enum', field: 'status', column: 'state', values: LINEAR_STATUS },
        { kind: 'enum', field: 'priority', column: 'priority', values: LINEAR_PRIORITY },
        {
          kind: 'ref',
          field: 'assignee.contact',
          columns: ['assigneeId'],
          target: PERSON,
          source: LINEAR_SOURCE,
          optional: true,
        },
      ],
    },
  ],
  facets: [
    {
      facet: LinearUser.id,
      of: PERSON,
      table: 'users',
      keys: [{ source: LINEAR_SOURCE, columns: ['id'] }],
      resource: 'linear:users',
      writable: false,
      fields: [column('displayName'), column('admin')],
    },
  ],
};

/** Slack: channels and what was said in them. A profile may name its owner in the directory. */
export const SLACK_MOUNT: Mount = {
  name: 'slack',
  label: 'Slack',
  tag: 4,
  source: SLACK_SOURCE,
  icon: 'ph--slack-logo--regular',
  credential: 'slack-bot',
  types: [
    {
      typename: Type.getTypename(Channel.Channel),
      table: 'channels',
      keys: [{ source: SLACK_SOURCE, columns: ['id'] }],
      resource: 'slack:channel:{id}',
      writable: false,
      fields: [column('name')],
    },
    {
      typename: Type.getTypename(Message.Message),
      table: 'messages',
      keys: [{ source: SLACK_SOURCE, columns: ['channelId', 'ts'] }],
      resource: 'slack:channel:{channelId}',
      writable: false,
      fields: [
        // Slack's `ts` is epoch seconds with a sequence after the dot.
        { kind: 'column', field: 'created', column: 'ts', codec: 'unix-s' },
        { kind: 'ref', field: 'sender.contact', columns: ['userId'], target: PERSON, source: SLACK_SOURCE },
        { kind: 'const', field: 'blocks.0._tag', value: 'text' },
        column('blocks.0.text', 'text'),
        column('threadId', 'threadTs'),
        // A message has no title of its own, and the type names no channel, so a card reads both from here.
        column('properties.subject', 'text'),
        { kind: 'template', field: 'properties.channel', template: '#{channelName}' },
      ],
    },
  ],
  facets: [
    {
      facet: SlackProfile.id,
      of: PERSON,
      table: 'users',
      keys: [
        { source: SLACK_SOURCE, columns: ['id'] },
        { source: DIRECTORY_SOURCE, columns: ['staffId'] },
      ],
      resource: 'slack:users',
      writable: false,
      fields: [column('handle'), column('title'), column('timezone')],
    },
  ],
};

/** The CRM, whose deals and notes take writes. It keeps a job title of its own for some of its users. */
export const CRM_MOUNT: Mount = {
  name: 'crm',
  label: 'CRM',
  tag: 5,
  source: CRM_SOURCE,
  icon: 'ph--handshake--regular',
  credential: 'crm-oauth',
  types: [
    {
      typename: PERSON,
      table: 'users',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:users',
      writable: false,
      fields: [
        column('jobTitle', 'title'),
        { kind: 'column', field: 'name', column: 'name', facet: CrmUser.id },
        { kind: 'column', field: 'role', column: 'role', facet: CrmUser.id },
      ],
    },
    {
      typename: ORGANIZATION,
      table: 'companies',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:accounts',
      writable: false,
      fields: [
        column('name'),
        { kind: 'template', field: 'description', template: '{industry}. Tier: {tier}.' },
        { kind: 'template', field: 'website', template: 'https://{domain}' },
      ],
    },
    {
      typename: Type.getTypename(Contact),
      table: 'contacts',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:accounts',
      writable: false,
      fields: [
        column('fullName', 'name'),
        column('email'),
        column('jobTitle', 'title'),
        { kind: 'ref', field: 'organization', columns: ['companyId'], target: ORGANIZATION, source: CRM_SOURCE },
      ],
    },
    {
      typename: PIPELINE,
      table: 'pipelines',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:pipeline:{id}',
      writable: false,
      fields: [column('name'), column('slug')],
    },
    {
      typename: DEAL,
      table: 'deals',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:pipeline:{pipelineId}',
      writable: true,
      fields: [
        column('name'),
        column('stage'),
        column('amount'),
        column('closeDate'),
        { kind: 'ref', field: 'organization', columns: ['companyId'], target: ORGANIZATION, source: CRM_SOURCE },
        { kind: 'ref', field: 'pipeline', columns: ['pipelineId'], target: PIPELINE, source: CRM_SOURCE },
        { kind: 'ref', field: 'owner', columns: ['ownerId'], target: PERSON, source: CRM_SOURCE },
      ],
    },
    {
      typename: Type.getTypename(Note),
      table: 'notes',
      keys: [{ source: CRM_SOURCE, columns: ['id'] }],
      resource: 'crm:pipeline:{pipelineId}',
      writable: true,
      fields: [
        column('body'),
        column('createdAt'),
        { kind: 'ref', field: 'deal', columns: ['dealId'], target: DEAL, source: CRM_SOURCE },
        { kind: 'ref', field: 'pipeline', columns: ['pipelineId'], target: PIPELINE, source: CRM_SOURCE },
        { kind: 'ref', field: 'author', columns: ['authorId'], target: PERSON, source: CRM_SOURCE },
      ],
    },
  ],
};

const repositories = new Map(GITHUB_REPOSITORIES.map((repo) => [repo.id, repo]));
const channels = new Map(SLACK_CHANNELS.map((channel) => [channel.id, channel]));

/** The five mounts with their rows. */
export const SOURCES: readonly MountSource[] = [
  { mount: DIRECTORY_MOUNT, tables: { teams: DIRECTORY_TEAMS, people: DIRECTORY_PEOPLE } },
  {
    mount: GITHUB_MOUNT,
    tables: {
      orgs: GITHUB_ORGS,
      users: GITHUB_USERS,
      repositories: GITHUB_REPOSITORIES,
      issues: GITHUB_ISSUES,
      // GitHub returns a pull request with its repository's owner and name.
      pull_requests: GITHUB_PULL_REQUESTS.map((row) => ({
        ...row,
        orgLogin: repositories.get(row.repoId)?.orgLogin ?? null,
        repoName: repositories.get(row.repoId)?.name ?? null,
      })),
    },
  },
  {
    mount: LINEAR_MOUNT,
    tables: { users: LINEAR_USERS, teams: LINEAR_TEAMS, projects: LINEAR_PROJECTS, issues: LINEAR_ISSUES },
  },
  {
    mount: SLACK_MOUNT,
    tables: {
      users: SLACK_USERS,
      channels: SLACK_CHANNELS,
      // Slack returns a message with the name of its channel.
      messages: SLACK_MESSAGES.map((row) => ({ ...row, channelName: channels.get(row.channelId)?.name ?? null })),
    },
  },
  {
    mount: CRM_MOUNT,
    tables: {
      users: CRM_USERS,
      companies: CRM_COMPANIES,
      contacts: CRM_CONTACTS,
      pipelines: CRM_PIPELINES,
      deals: CRM_DEALS,
      notes: CRM_NOTES,
    },
  },
];

/** The mounts alone. */
export const MOUNTS: readonly Mount[] = SOURCES.map(({ mount }) => mount);
