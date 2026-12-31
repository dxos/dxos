//
// Copyright 2026 DXOS.org
//

import { type Database, Obj, Ref, Type } from '@dxos/echo';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import {
  CRM_COMPANIES,
  CRM_CONTACTS,
  CRM_DEALS,
  CRM_NOTES,
  CRM_PIPELINE_MEMBERS,
  CRM_PIPELINES,
  DIRECTORY_COMPENSATION,
  DIRECTORY_IDENTITIES,
  DIRECTORY_PEOPLE,
  DIRECTORY_TEAMS,
  GITHUB_COLLABORATORS,
  GITHUB_ISSUES,
  GITHUB_ORGS,
  GITHUB_PULL_REQUESTS,
  GITHUB_REPOSITORIES,
  GITHUB_USERS,
  LINEAR_ISSUES,
  LINEAR_PROJECTS,
  LINEAR_TEAM_MEMBERS,
  LINEAR_TEAMS,
  SLACK_CHANNEL_MEMBERS,
  SLACK_CHANNELS,
  SLACK_MESSAGES,
} from './data.ts';
import { Compensation, Contact, Deal, Identity, Note, Pipeline, Project, Team } from './types.ts';

/** The systems the company's rows come from. */
export type SourceName = 'directory' | 'github' | 'linear' | 'slack' | 'crm';

export const SOURCE_LABELS: Readonly<Record<SourceName, string>> = {
  directory: 'Directory',
  github: 'GitHub',
  linear: 'Linear',
  slack: 'Slack',
  crm: 'CRM',
};

/** Each type of the ontology with the systems that feed it. */
const TYPE_SOURCES: readonly (readonly [Type.AnyEntity, readonly SourceName[]])[] = [
  [Person.Person, ['directory', 'github', 'linear', 'slack', 'crm']],
  [Team, ['directory', 'linear']],
  [Identity, ['directory']],
  [Compensation, ['directory']],
  [Organization.Organization, ['github', 'crm']],
  [Repo.Repo, ['github']],
  [Task.Task, ['github', 'linear']],
  [PullRequest.PullRequest, ['github']],
  [Project, ['linear']],
  [Channel.Channel, ['slack']],
  [Message.Message, ['slack']],
  [Contact, ['crm']],
  [Pipeline, ['crm']],
  [Deal, ['crm']],
  [Note, ['crm']],
];

/** The fifteen types of the company ontology. */
export const COMPANY_TYPES: readonly Type.AnyEntity[] = TYPE_SOURCES.map(([type]) => type);

/** The most systems a badge names before it only counts them, so that it fits beside the type's name. */
const MAX_NAMED_SOURCES = 2;

/** The systems that feed each type, by typename, as a short label. */
export const SOURCE_BADGES: Readonly<Record<string, string>> = Object.fromEntries(
  TYPE_SOURCES.map(([type, sources]) => [
    Type.getTypename(type),
    sources.length > MAX_NAMED_SOURCES
      ? `${sources.length} systems`
      : sources.map((source) => SOURCE_LABELS[source]).join(' + '),
  ]),
);

/** A source resource: the unit a system grants access to, which governs the rows that belong to it. */
export type Resource = {
  /** The permission key, such as `github:repo:alienlabs/cairn`. */
  id: string;
  system: SourceName;
  title: string;
  /** The directory ids of the people who may read it. */
  audience: ReadonlySet<string>;
};

const STAFF = 'directory:staff';
const HR = 'directory:hr';
const CRM_ACCOUNTS = 'crm:accounts';

const HR_TEAM = 'team_people';

/** The person an account of a system belongs to; an account with no identity row belongs to nobody. */
const personOfAccount = new Map(
  DIRECTORY_IDENTITIES.map(({ system, handle, personId }) => [`${system}:${handle}`, personId]),
);

const resolve = (system: SourceName, handles: readonly string[]): Set<string> =>
  new Set(handles.flatMap((handle) => personOfAccount.get(`${system}:${handle}`) ?? []));

/** Every account of a system, which is who reads what the system does not restrict. */
const accountsOf = (system: SourceName): string[] =>
  DIRECTORY_IDENTITIES.filter((identity) => identity.system === system).map(({ handle }) => handle);

const staff: ReadonlySet<string> = new Set(DIRECTORY_PEOPLE.map(({ id }) => id));

const repoResource = (repoId: number): string => {
  const repo = GITHUB_REPOSITORIES.find(({ id }) => id === repoId);
  return `github:repo:${repo?.orgLogin}/${repo?.name}`;
};
const teamResource = (teamId: string): string => `linear:team:${LINEAR_TEAMS.find(({ id }) => id === teamId)?.key}`;
const channelResource = (channelId: string): string =>
  `slack:channel:${SLACK_CHANNELS.find(({ id }) => id === channelId)?.name}`;
const pipelineResource = (pipelineId: string): string =>
  `crm:pipeline:${CRM_PIPELINES.find(({ id }) => id === pipelineId)?.slug}`;

/** Every resource of the five systems, with its audience computed from the system's own membership table. */
export const RESOURCES: readonly Resource[] = [
  { id: STAFF, system: 'directory', title: 'Staff directory', audience: staff },
  {
    id: HR,
    system: 'directory',
    title: 'Compensation',
    audience: new Set(DIRECTORY_PEOPLE.filter(({ teamId }) => teamId === HR_TEAM).map(({ id }) => id)),
  },
  ...GITHUB_REPOSITORIES.map((repo): Resource => {
    const collaborators = GITHUB_COLLABORATORS.filter(({ repoId }) => repoId === repo.id).map(({ login }) => login);
    return {
      id: repoResource(repo.id),
      system: 'github',
      title: `${repo.orgLogin}/${repo.name}`,
      // A public repository is readable by anyone, GitHub account or not.
      audience: repo.private ? resolve('github', collaborators) : staff,
    };
  }),
  ...LINEAR_TEAMS.map((team): Resource => {
    const members = LINEAR_TEAM_MEMBERS.filter(({ teamId }) => teamId === team.id).map(({ userId }) => userId);
    return {
      id: teamResource(team.id),
      system: 'linear',
      title: `${team.key} · ${team.name}`,
      audience: resolve('linear', team.private ? members : accountsOf('linear')),
    };
  }),
  ...SLACK_CHANNELS.map((channel): Resource => {
    const members = SLACK_CHANNEL_MEMBERS.filter(({ channelId }) => channelId === channel.id).map(
      ({ userId }) => userId,
    );
    return {
      id: channelResource(channel.id),
      system: 'slack',
      title: `#${channel.name}`,
      audience: resolve('slack', channel.isPrivate ? members : accountsOf('slack')),
    };
  }),
  ...CRM_PIPELINES.map((pipeline): Resource => {
    const members = CRM_PIPELINE_MEMBERS.filter(({ pipelineId }) => pipelineId === pipeline.id).map(
      ({ userId }) => userId,
    );
    return {
      id: pipelineResource(pipeline.id),
      system: 'crm',
      title: `${pipeline.name} pipeline`,
      audience: resolve('crm', members),
    };
  }),
  {
    id: CRM_ACCOUNTS,
    system: 'crm',
    title: 'Companies and contacts',
    audience: resolve('crm', accountsOf('crm')),
  },
];

const resourceById = new Map(RESOURCES.map((resource) => [resource.id, resource]));

/** A reader of the company graph: a person of the directory, or nobody, to whom nothing is withheld. */
export type Reader = { id: string; name: string; title: string };

export const READERS: readonly Reader[] = DIRECTORY_PEOPLE.map(({ id, fullName, title }) => ({
  id,
  name: fullName,
  title,
}));

/** Whether the reader may read the resource; a resource that is not known is read by nobody. */
export const canRead = (reader: string | undefined, resourceId: string): boolean =>
  reader === undefined || resourceById.get(resourceId)?.audience.has(reader) === true;

/** The resources withheld from the reader. */
export const withheldFrom = (reader: string | undefined): Resource[] =>
  RESOURCES.filter(({ id }) => !canRead(reader, id));

/** How many of the company's rows a reader was given. */
export type SeedResult = { visible: number; total: number };

const GITHUB_STATUS: Readonly<Record<string, Task.Status>> = { open: 'todo', closed: 'done' };

const LINEAR_STATUS: Readonly<Record<string, Task.Status>> = {
  'Backlog': 'backlog',
  'Todo': 'todo',
  'In Progress': 'started',
  'In Review': 'review',
  'Done': 'done',
  'Canceled': 'cancelled',
};

/** Linear's codes, of which 0 is no priority. */
const LINEAR_PRIORITY: readonly (Task.Priority | undefined)[] = [undefined, 'urgent', 'high', 'medium', 'low'];

const PULL_REQUEST_STATES: readonly PullRequest.State[] = ['open', 'closed', 'merged', 'draft'];

/**
 * Adds to the database the rows of the company that the reader may read, each as an object of the type its system's
 * table maps to. A row is governed by one resource, and is left out when the reader is not of that resource's audience.
 */
export const seedCompany = (db: Database.Database, reader?: string): SeedResult => {
  const result = { visible: 0, total: 0 };
  const add = <T extends Obj.Unknown>(resource: string, make: () => T | undefined): T | undefined => {
    result.total++;
    const object = canRead(reader, resource) ? make() : undefined;
    if (!object) {
      return undefined;
    }
    result.visible++;
    // Added as an object of any type, since `add` infers no type from a type parameter; it returns what it is given.
    db.add<Obj.Unknown>(object);
    return object;
  };

  //
  // Directory.
  //

  const teamNames = new Map(DIRECTORY_TEAMS.map(({ id, name }) => [id, name]));
  const personNames = new Map(DIRECTORY_PEOPLE.map(({ id, fullName }) => [id, fullName]));
  for (const { name, description } of DIRECTORY_TEAMS) {
    add(STAFF, () => Obj.make(Team, { name, description }));
  }
  const people = new Map(
    DIRECTORY_PEOPLE.map((row) => [
      row.id,
      add(STAFF, () =>
        Person.make({
          fullName: row.fullName,
          jobTitle: row.title,
          department: teamNames.get(row.teamId),
          emails: [{ label: 'work', value: row.email }],
          fields: [
            { label: 'Office', value: row.location },
            { label: 'Started', value: row.startedOn },
            ...(row.managerId ? [{ label: 'Manager', value: personNames.get(row.managerId) ?? row.managerId }] : []),
          ],
        }),
      ),
    ]),
  );
  // A GitHub account that is nobody's in the directory is a person all the same.
  const outsiders = new Map(
    GITHUB_USERS.filter(({ login }) => !personOfAccount.has(`github:${login}`)).map(({ login, name }) => [
      login,
      add(STAFF, () => Person.make({ fullName: name, nickname: login })),
    ]),
  );
  const personOf = (system: SourceName, handle: string | null): Person.Person | undefined => {
    const id = handle === null ? undefined : personOfAccount.get(`${system}:${handle}`);
    return id ? people.get(id) : handle !== null && system === 'github' ? outsiders.get(handle) : undefined;
  };
  const actorOf = (system: SourceName, handle: string | null) => {
    const person = personOf(system, handle);
    return person ? { contact: Ref.make(person), ...(person.fullName && { name: person.fullName }) } : undefined;
  };

  for (const { personId, system, handle } of DIRECTORY_IDENTITIES) {
    const person = people.get(personId);
    add(STAFF, () => person && Obj.make(Identity, { system, handle, person: Ref.make(person) }));
  }
  for (const { personId, band, baseSalary, currency, equity } of DIRECTORY_COMPENSATION) {
    const person = people.get(personId);
    add(HR, () => person && Obj.make(Compensation, { band, baseSalary, currency, equity, person: Ref.make(person) }));
  }

  //
  // GitHub.
  //

  const orgs = new Map(
    GITHUB_ORGS.map(({ login, name, description }) => [
      login,
      add(STAFF, () => Organization.make({ name, description, website: `https://github.com/${login}` })),
    ]),
  );
  const repos = new Map(
    GITHUB_REPOSITORIES.map((row) => {
      const organization = orgs.get(row.orgLogin);
      return [
        row.id,
        add(repoResource(row.id), () =>
          Repo.make({
            name: row.name,
            owner: row.orgLogin,
            url: `https://github.com/${row.orgLogin}/${row.name}`,
            description: row.description,
            language: row.language,
            ...(organization && { organization: Ref.make(organization) }),
          }),
        ),
      ];
    }),
  );
  const issues = new Map(
    GITHUB_ISSUES.map((row) => {
      const assignee = actorOf('github', row.assigneeLogin);
      return [
        `${row.repoId}#${row.number}`,
        add(repoResource(row.repoId), () =>
          Task.make({
            title: row.title,
            description: row.body,
            status: GITHUB_STATUS[row.state],
            ...(assignee && { assignee }),
          }),
        ),
      ];
    }),
  );
  for (const row of GITHUB_PULL_REQUESTS) {
    const repository = repos.get(row.repoId);
    const repo = GITHUB_REPOSITORIES.find(({ id }) => id === row.repoId);
    const closed = issues.get(`${row.repoId}#${row.closesIssueNumber}`);
    const state = PULL_REQUEST_STATES.find((state) => state === row.state);
    add(
      repoResource(row.repoId),
      () =>
        repo &&
        state &&
        PullRequest.make({
          owner: repo.orgLogin,
          repo: repo.name,
          number: row.number,
          title: row.title,
          state,
          author: row.authorLogin,
          description: row.body,
          ...(repository && { repository: Ref.make(repository) }),
          ...(closed && { closes: [Ref.make(closed)] }),
        }),
    );
  }

  //
  // Linear.
  //

  const linearTeams = new Map(
    LINEAR_TEAMS.map((row) => [
      row.id,
      add(teamResource(row.id), () => Obj.make(Team, { name: row.name, key: row.key, private: row.private })),
    ]),
  );
  for (const row of LINEAR_PROJECTS) {
    const team = linearTeams.get(row.teamId);
    const lead = personOf('linear', row.leadId);
    add(
      teamResource(row.teamId),
      () =>
        team &&
        lead &&
        Obj.make(Project, {
          name: row.name,
          state: row.state,
          targetDate: row.targetDate,
          ...(row.customerDomain && { customerDomain: row.customerDomain }),
          team: Ref.make(team),
          lead: Ref.make(lead),
        }),
    );
  }
  for (const row of LINEAR_ISSUES) {
    const assignee = actorOf('linear', row.assigneeId);
    const priority = LINEAR_PRIORITY[row.priority];
    add(teamResource(row.teamId), () =>
      Task.make({
        title: `${row.identifier} ${row.title}`,
        status: LINEAR_STATUS[row.state],
        ...(priority && { priority }),
        ...(assignee && { assignee }),
      }),
    );
  }

  //
  // Slack.
  //

  for (const channel of SLACK_CHANNELS) {
    add(channelResource(channel.id), () => Channel.make({ name: channel.name }));
  }
  const channelNames = new Map(SLACK_CHANNELS.map(({ id, name }) => [id, name]));
  for (const row of SLACK_MESSAGES) {
    const sender = actorOf('slack', row.userId);
    add(
      channelResource(row.channelId),
      () =>
        sender &&
        Message.make({
          // Slack's `ts` is epoch seconds with a sequence after the dot.
          created: new Date(Number.parseFloat(row.ts) * 1000).toISOString(),
          sender,
          blocks: [{ _tag: 'text', text: row.text }],
          ...(row.threadTs && { threadId: row.threadTs }),
          // A message has no title of its own, and the type names no channel, so a card reads both from here.
          properties: { subject: row.text, channel: `#${channelNames.get(row.channelId)}` },
        }),
    );
  }

  //
  // CRM.
  //

  const companies = new Map(
    CRM_COMPANIES.map((row) => [
      row.id,
      add(CRM_ACCOUNTS, () =>
        Organization.make({
          name: row.name,
          description: `${row.industry}. Tier: ${row.tier}.`,
          website: `https://${row.domain}`,
        }),
      ),
    ]),
  );
  for (const row of CRM_CONTACTS) {
    const organization = companies.get(row.companyId);
    add(
      CRM_ACCOUNTS,
      () =>
        organization &&
        Obj.make(Contact, {
          fullName: row.name,
          email: row.email,
          jobTitle: row.title,
          organization: Ref.make(organization),
        }),
    );
  }
  const pipelines = new Map(
    CRM_PIPELINES.map((row) => [
      row.id,
      add(pipelineResource(row.id), () => Obj.make(Pipeline, { name: row.name, slug: row.slug })),
    ]),
  );
  const deals = new Map(
    CRM_DEALS.map((row) => {
      const organization = companies.get(row.companyId);
      const pipeline = pipelines.get(row.pipelineId);
      const owner = personOf('crm', row.ownerId);
      return [
        row.id,
        add(
          pipelineResource(row.pipelineId),
          () =>
            organization &&
            pipeline &&
            owner &&
            Obj.make(Deal, {
              name: row.name,
              stage: row.stage,
              amount: row.amount,
              closeDate: row.closeDate,
              organization: Ref.make(organization),
              pipeline: Ref.make(pipeline),
              owner: Ref.make(owner),
            }),
        ),
      ];
    }),
  );
  for (const row of CRM_NOTES) {
    const deal = deals.get(row.dealId);
    const pipeline = pipelines.get(row.pipelineId);
    const author = personOf('crm', row.authorId);
    add(
      pipelineResource(row.pipelineId),
      () =>
        deal &&
        pipeline &&
        author &&
        Obj.make(Note, {
          body: row.body,
          createdAt: row.createdAt,
          deal: Ref.make(deal),
          pipeline: Ref.make(pipeline),
          author: Ref.make(author),
        }),
    );
  }

  return result;
};
