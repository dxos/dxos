//
// Copyright 2026 DXOS.org
//

// Who may read and write what of the company, as grants of @dxos/permission that its own `check` decides.
// A group is what the package has for one: a space that stands for its members. Each thing a system grants access to
// (a repository, a channel, a pipeline, the compensation columns) is such a space.

import * as Effect from 'effect/Effect';

import { type Obj, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Check, Grant, Permission, Policy, Principal, Requirement, Subject } from '@dxos/permission';
import { Person } from '@dxos/types';

import { type CompanyObject, findObject } from './company.ts';
import { TODAY } from './credentials.ts';
import {
  CRM_PIPELINE_MEMBERS,
  CRM_PIPELINES,
  DIRECTORY_PEOPLE,
  DIRECTORY_TEAMS,
  GITHUB_COLLABORATORS,
  GITHUB_ORGS,
  GITHUB_REPOSITORIES,
  LINEAR_TEAM_MEMBERS,
  LINEAR_TEAMS,
  SLACK_CHANNEL_MEMBERS,
  SLACK_CHANNELS,
} from './data.ts';
import { type Access, type MappedFacet, type Part } from './mapping.ts';
import { DIRECTORY_SOURCE } from './mounts.ts';
import { Compensation, Team } from './types.ts';

//
// Permissions, each defined once.
//

/** Reads everything of a resource: objects and facets. */
export const ReadData = Permission.define({ command: '/data/read', name: 'Read', icon: 'ph--eye--regular' });
/** Reads the fields of objects, and no facet. */
export const ReadObject = Permission.define({ command: '/data/read/object', name: 'Read objects' });
export const ReadFacet = Permission.define({ command: '/data/read/facet', name: 'Read facet' });
export const WriteData = Permission.define({
  command: '/data/write',
  name: 'Write',
  icon: 'ph--pencil-simple--regular',
});
export const WriteObject = Permission.define({ command: '/data/write/object', name: 'Write objects' });
export const WriteFacet = Permission.define({ command: '/data/write/facet', name: 'Write facet' });

/** The systems whose operations the gateway calls. */
export type ServiceName = 'directory' | 'github' | 'linear' | 'slack' | 'crm';

const calls = (service: ServiceName, label: string) => ({
  /** Calls the operations of the service that change nothing. */
  read: Permission.define({ command: `/service/${service}/read`, name: `Call ${label}`, icon: 'ph--plug--regular' }),
  /** Calls the operations of the service that change something. */
  write: Permission.define({
    command: `/service/${service}/write`,
    name: `Call ${label} to change`,
    icon: 'ph--plugs-connected--regular',
  }),
});

/**
 * What a service's operations require of their caller. These are apart from the data permissions: a call that returns
 * data passes both checks, its own and that of the data.
 */
export const SERVICE_PERMISSIONS: Readonly<Record<ServiceName, ReturnType<typeof calls>>> = {
  directory: calls('directory', 'Directory'),
  github: calls('github', 'GitHub'),
  linear: calls('linear', 'Linear'),
  slack: calls('slack', 'Slack'),
  crm: calls('crm', 'CRM'),
};

const isService = (system: string): system is ServiceName => system in SERVICE_PERMISSIONS;

/** Whether the permission is one of the common data permissions, rather than one a service operation requires. */
export const isDataPermission = ({ command }: Permission.Definition): boolean => command.startsWith('/data/');

/** Whether holding the permission changes nothing. */
export const isReadPermission = ({ command }: Permission.Definition): boolean => /\/read(\/|$)/.test(command);

//
// Actors and groups.
//

export type ActorKind = 'person' | 'agent' | 'service';

/** Someone or something that reads the graph: a person, an agent that acts for one, or a service. */
export type Actor = {
  id: string;
  name: string;
  kind: ActorKind;
  /** What the actor is: a job title, or what it does. */
  title: string;
  principal: Principal.Principal;
  /** The person an agent acts for, by actor id. */
  actsFor?: string;
};

export type SystemName = 'directory' | 'github' | 'linear' | 'slack' | 'crm' | 'graph';

/**
 * A group: a space that stands for its members, which is the one notion of a group the permission package has.
 * What the group may reach is what lies in its space, so each group is also the scope of its grants.
 */
export type Group = {
  /** The id of the source resource the group is the audience of, such as `github:repo:3`. */
  id: string;
  name: string;
  system: SystemName;
  /** What makes someone a member. */
  basis: string;
  spaceId: string;
  principal: Principal.Principal;
  /** Actor ids. */
  members: readonly string[];
};

/** The group that holds what is written in the graph itself. */
export const GRAPH = 'graph';
const STAFF = 'directory:staff';
const HR = 'directory:hr';

/** What the package asks of a member; it is never read, since no policy here names a role. */
const MEMBER = 'member';

const spaceIdOf = (id: string): string => id.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const group = (id: string, name: string, system: SystemName, basis: string, members: readonly string[]): Group => {
  const spaceId = spaceIdOf(id);
  return { id, name, system, basis, spaceId, principal: Principal.space(spaceId), members: [...new Set(members)] };
};

const person = (column: 'githubLogin' | 'slackId' | 'linearId' | 'crmId', handles: readonly string[]): string[] =>
  DIRECTORY_PEOPLE.filter((row) => handles.some((handle) => row[column] === handle)).map(({ id }) => id);

const holders = (column: 'githubLogin' | 'slackId' | 'linearId' | 'crmId'): string[] =>
  DIRECTORY_PEOPLE.filter((row) => row[column] !== null).map(({ id }) => id);

const staff = DIRECTORY_PEOPLE.map(({ id }) => id);

export const GROUPS: readonly Group[] = [
  group(GRAPH, 'Alien Labs graph', 'graph', 'Everyone in the directory', staff),
  group(STAFF, 'Staff directory', 'directory', 'Everyone in the directory', staff),
  group(
    HR,
    'Compensation',
    'directory',
    'The People Operations team',
    DIRECTORY_PEOPLE.filter(({ teamId }) => teamId === 'team_people').map(({ id }) => id),
  ),
  ...DIRECTORY_TEAMS.map((team) =>
    group(
      `team:${team.id}`,
      `${team.name} team`,
      'directory',
      'The team in the directory',
      DIRECTORY_PEOPLE.filter(({ teamId }) => teamId === team.id).map(({ id }) => id),
    ),
  ),
  ...GITHUB_ORGS.map((org) => group(`github:org:${org.login}`, org.name, 'github', 'Public: everyone', staff)),
  group('github:users', 'GitHub members', 'github', 'Has a GitHub account', holders('githubLogin')),
  ...GITHUB_REPOSITORIES.map((repo) =>
    group(
      `github:repo:${repo.id}`,
      `${repo.orgLogin}/${repo.name}`,
      'github',
      repo.private ? 'Collaborator of the private repository' : 'Public repository: everyone',
      repo.private
        ? person(
            'githubLogin',
            GITHUB_COLLABORATORS.filter(({ repoId }) => repoId === repo.id).map(({ login }) => login),
          )
        : staff,
    ),
  ),
  group('linear:users', 'Linear workspace', 'linear', 'Has a Linear seat', holders('linearId')),
  ...LINEAR_TEAMS.map((team) =>
    group(
      `linear:team:${team.id}`,
      `${team.key} · ${team.name}`,
      'linear',
      team.private ? 'Member of the private team' : 'Open team: every Linear seat',
      team.private
        ? person(
            'linearId',
            LINEAR_TEAM_MEMBERS.filter(({ teamId }) => teamId === team.id).map(({ userId }) => userId),
          )
        : holders('linearId'),
    ),
  ),
  group('slack:users', 'Slack workspace', 'slack', 'Has a Slack account', holders('slackId')),
  ...SLACK_CHANNELS.map((channel) =>
    group(
      `slack:channel:${channel.id}`,
      `#${channel.name}`,
      'slack',
      channel.isPrivate ? 'Member of the private channel' : 'Public channel: every Slack account',
      channel.isPrivate
        ? person(
            'slackId',
            SLACK_CHANNEL_MEMBERS.filter(({ channelId }) => channelId === channel.id).map(({ userId }) => userId),
          )
        : holders('slackId'),
    ),
  ),
  group('crm:users', 'CRM users', 'crm', 'Has a CRM seat', holders('crmId')),
  group('crm:accounts', 'Companies and contacts', 'crm', 'Has a CRM seat', holders('crmId')),
  ...CRM_PIPELINES.map((pipeline) =>
    group(
      `crm:pipeline:${pipeline.id}`,
      `${pipeline.name} pipeline`,
      'crm',
      'Member of the pipeline',
      person(
        'crmId',
        CRM_PIPELINE_MEMBERS.filter(({ pipelineId }) => pipelineId === pipeline.id).map(({ userId }) => userId),
      ),
    ),
  ),
];

const groupById = new Map(GROUPS.map((entry) => [entry.id, entry]));

export const findGroup = (id: string): Group | undefined => groupById.get(id);

const identityOf = (id: string): Principal.Principal =>
  Principal.identity(`did:halo:${id.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`);

const AGENT = 'agent_dario';
const GITHUB_SYNC = 'service_github_sync';
const PAYROLL = 'service_payroll';

export const ACTORS: readonly Actor[] = [
  ...DIRECTORY_PEOPLE.map(({ id, fullName, title }): Actor => ({
    id,
    name: fullName,
    kind: 'person',
    title,
    principal: identityOf(id),
  })),
  {
    id: AGENT,
    name: "Dario's agent",
    kind: 'agent',
    title: 'Prepares renewals for Dario Kessler',
    principal: identityOf(AGENT),
    actsFor: 'emp_dario',
  },
  {
    id: GITHUB_SYNC,
    name: 'GitHub sync',
    kind: 'service',
    title: 'Keeps the GitHub mount fresh',
    principal: Principal.make('service://alienlabs.io/github-sync'),
  },
  {
    id: PAYROLL,
    name: 'Payroll export',
    kind: 'service',
    title: 'Sends pay to the payroll provider each month',
    principal: Principal.make('service://alienlabs.io/payroll-export'),
  },
];

const actorById = new Map(ACTORS.map((actor) => [actor.id, actor]));

export const findActor = (id: string | undefined): Actor | undefined => (id ? actorById.get(id) : undefined);

/** The groups an actor is a member of. */
export const groupsOf = (actor: Actor): Group[] => GROUPS.filter(({ members }) => members.includes(actor.id));

//
// Scopes and grants.
//

/** What a grant is about. Every scope lies in one group's space, since a grant's subject is a space or an object in it. */
export type Scope =
  /** Everything in the group's space: the objects and facets its source resource governs. */
  | { kind: 'resource'; group: string }
  /** The objects of one type in the space. */
  | { kind: 'type'; group: string; typename: string }
  /** One facet, of every object in the space. */
  | { kind: 'facet'; group: string; facet: string }
  /** One object, or one facet of it. */
  | { kind: 'object'; group: string; object: Obj.ID; facet?: string };

/** How an actor comes to hold a grant. */
export type Held =
  | { kind: 'direct' }
  | { kind: 'group'; group: string }
  /** Given by another actor out of what they hold, directly or through a group. */
  | { kind: 'delegation'; by: string; through?: string };

/** What is known of a grant beside its payload: the package's `meta` is untyped, so it is kept here. */
export type GrantInfo = {
  scope: Scope;
  definitions: readonly Permission.Definition[];
  held: Held;
};

/** A grant an actor or a group holds. */
export type Holding = GrantInfo & { grant: Grant.Grant };

const PERSON = Type.getTypename(Person.Person);

const spaceOf = (id: string): string => groupById.get(id)?.spaceId ?? spaceIdOf(id);

const subjectOf = (scope: Scope): Subject.Subject =>
  scope.kind === 'object' ? Subject.object(spaceOf(scope.group), scope.object) : Subject.space(spaceOf(scope.group));

const policyOf = (scope: Scope): Policy.Policy => {
  switch (scope.kind) {
    case 'type':
      return [Policy.eq('.args.type', scope.typename)];
    case 'facet':
      return [Policy.eq('.args.facet', scope.facet)];
    case 'object':
      return scope.facet ? [Policy.eq('.args.facet', scope.facet)] : [];
    default:
      return [];
  }
};

/** The time every check is made at, so that a grant's window does not depend on the clock. */
export const NOW = Date.parse(TODAY);

/** How long an agent holds what its person lends it. */
const AGENT_DAYS = 7;

export type AccessModel = {
  actors: readonly Actor[];
  groups: readonly Group[];
  grants: readonly Grant.Grant[];
  info: ReadonlyMap<string, GrantInfo>;
  source: Check.GrantSource;
  /** The objects that some grant names one by one, which a remembered answer must tell apart. */
  named: ReadonlySet<string>;
  answers: Map<string, Check.Result>;
};

/** Every grant of the company, derived from the membership tables of its systems. */
export const buildAccess: Effect.Effect<AccessModel> = Effect.gen(function* () {
  const grants: Grant.Grant[] = [];
  const info = new Map<string, GrantInfo>();
  const add = (grant: Grant.Grant, entry: GrantInfo): Grant.Grant => {
    grants.push(grant);
    info.set(grant.id, entry);
    return grant;
  };
  const permissions = (definitions: readonly Permission.Definition[], scope: Scope) =>
    definitions.map(({ command }) => Permission.make({ subject: subjectOf(scope), command, policy: policyOf(scope) }));

  /** A grant the group's space issues: to all its members when no actor is named. */
  const root = Effect.fnUntraced(function* (scope: Scope, definitions: readonly Permission.Definition[], to?: Actor) {
    const space = Principal.space(spaceOf(scope.group));
    const grant = yield* Grant.make({
      issuer: space,
      audience: to?.principal ?? space,
      permissions: permissions(definitions, scope),
      delegable: true,
    });
    return add(grant, { scope, definitions, held: to ? { kind: 'direct' } : { kind: 'group', group: scope.group } });
  });

  /** What a person lends an agent out of a grant they hold: fewer permissions, and for a week. */
  const lend = Effect.fnUntraced(function* (
    parent: Grant.Grant,
    by: Actor,
    to: Actor,
    definitions: readonly Permission.Definition[],
  ) {
    const held = info.get(parent.id);
    if (!held) {
      return undefined;
    }
    const viaGroup = held.held.kind === 'group' ? held.held.group : undefined;
    const grant = yield* Grant.attenuate(
      [parent],
      {
        audience: to.principal,
        permissions: permissions(definitions, held.scope).map(({ subject, command }) =>
          Permission.make({ subject, command }),
        ),
        expiresAt: Grant.inDays(AGENT_DAYS, NOW),
      },
      // A grant a space holds is re-granted by one of its members, whom the package asks to sign.
      { now: NOW, ...(viaGroup && { signer: { did: by.principal, role: MEMBER } }) },
    ).pipe(Effect.orDie);
    return add(grant, {
      scope: held.scope,
      definitions,
      held: { kind: 'delegation', by: by.id, ...(viaGroup && { through: viaGroup }) },
    });
  });

  /** What the members of a system's resource hold: the data, and the calls of the system's operations. */
  const reads = ({ system }: Group) => [ReadData, ...(isService(system) ? [SERVICE_PERMISSIONS[system].read] : [])];
  const writes = ({ system }: Group) => [WriteData, ...(isService(system) ? [SERVICE_PERMISSIONS[system].write] : [])];
  const privateRepos = new Set(GITHUB_REPOSITORIES.filter((repo) => repo.private).map(({ id }) => `github:repo:${id}`));
  /** The resources whose members may write. */
  const writable = (id: string) =>
    id === HR ||
    id === GRAPH ||
    privateRepos.has(id) ||
    ['linear:team:', 'slack:channel:', 'crm:pipeline:'].some((prefix) => id.startsWith(prefix));

  const held = new Map<string, Grant.Grant>();
  for (const entry of GROUPS) {
    const { id } = entry;
    if (id === STAFF) {
      // The directory is read type by type, so that a table added to it later is not read by default.
      held.set(`${id}:person`, yield* root({ kind: 'type', group: id, typename: PERSON }, [ReadObject]));
      yield* root({ kind: 'type', group: id, typename: Type.getTypename(Team) }, [ReadObject]);
      held.set(`${id}:calls`, yield* root({ kind: 'resource', group: id }, [SERVICE_PERMISSIONS.directory.read]));
    } else if (!id.startsWith('team:')) {
      held.set(
        id,
        yield* root({ kind: 'resource', group: id }, [...reads(entry), ...(writable(id) ? writes(entry) : [])]),
      );
    }
  }

  // Each person reads their own pay, which is a grant on one object.
  const own = new Map<string, Grant.Grant>();
  for (const actor of ACTORS) {
    const object = findObject(PERSON, { source: DIRECTORY_SOURCE, id: actor.id });
    if (object) {
      own.set(
        actor.id,
        yield* root({ kind: 'object', group: HR, object: object.id, facet: Compensation.id }, [ReadFacet], actor),
      );
    }
  }

  // The services hold what they were given one by one; they are members of nothing.
  const sync = actorById.get(GITHUB_SYNC);
  const payroll = actorById.get(PAYROLL);
  if (sync) {
    for (const entry of GROUPS.filter(({ system }) => system === 'github')) {
      yield* root({ kind: 'resource', group: entry.id }, reads(entry), sync);
    }
  }
  if (payroll) {
    yield* root({ kind: 'type', group: STAFF, typename: PERSON }, [ReadObject], payroll);
    yield* root({ kind: 'facet', group: HR, facet: Compensation.id }, [ReadFacet], payroll);
    yield* root({ kind: 'resource', group: STAFF }, [SERVICE_PERMISSIONS.directory.read], payroll);
    yield* root({ kind: 'resource', group: HR }, [SERVICE_PERMISSIONS.directory.read], payroll);
  }

  // The agent holds only what its person lent it, read-only.
  const agent = actorById.get(AGENT);
  const lender = agent?.actsFor ? actorById.get(agent.actsFor) : undefined;
  if (agent && lender) {
    const CRM_READ = [ReadData, SERVICE_PERMISSIONS.crm.read];
    const lent: readonly (readonly [Grant.Grant | undefined, readonly Permission.Definition[]])[] = [
      [held.get(`${STAFF}:person`), [ReadObject]],
      [held.get(`${STAFF}:calls`), [SERVICE_PERMISSIONS.directory.read]],
      [held.get('crm:accounts'), CRM_READ],
      [held.get('crm:users'), CRM_READ],
      [held.get('crm:pipeline:pl_enterprise'), CRM_READ],
      [own.get(lender.id), [ReadFacet]],
    ];
    for (const [parent, definitions] of lent) {
      if (parent) {
        yield* lend(parent, lender, agent, definitions);
      }
    }
  }

  return {
    actors: ACTORS,
    groups: GROUPS,
    grants,
    info,
    source: Check.fromGrants({
      grants,
      members: GROUPS.flatMap(({ spaceId, members }) =>
        members.flatMap((id) => {
          const actor = actorById.get(id);
          return actor ? [{ spaceId, principal: actor.principal, role: MEMBER }] : [];
        }),
      ),
    }),
    named: new Set([...info.values()].flatMap(({ scope }) => (scope.kind === 'object' ? [scope.object] : []))),
    answers: new Map(),
  };
});

let loaded: Promise<AccessModel> | undefined;

/** The access model, built once: a grant's id is a hash, which takes a turn of the event loop to make. */
export const loadAccess = (): Promise<AccessModel> => (loaded ??= EffectEx.runPromise(buildAccess));

//
// Checks.
//

/** What a check is about: an object in a group's space. */
export type Target = {
  /** The id of the group whose space it lies in. */
  group: string;
  /** The id of the object; the whole space when absent. */
  id?: string;
  type?: string;
  facet?: string;
};

/** The argument a plain read or write of the graph names its subject by. */
const SUBJECT = 'subject';

const requirements = new Map<string, Requirement.Requirement>();

/** The requirement of a read or a write made in the graph itself, which no service operation stands for. */
export const requirementOf = (definition: Permission.Definition): Requirement.Requirement => {
  const requirement =
    requirements.get(definition.command) ?? Requirement.make(definition, { subject: Requirement.arg(SUBJECT) });
  requirements.set(definition.command, requirement);
  return requirement;
};

/**
 * Asks the package whether the actor meets the requirement for the target, and by which chain of grants. `argument`
 * is the name the requirement's subject selector reads, such as `repo` of `.args.repo`.
 */
export const check = (
  model: AccessModel,
  actor: Actor,
  requirement: Requirement.Requirement,
  { group, id, type, facet }: Target,
  argument: string = SUBJECT,
): Check.Result => {
  // Only an object some grant names needs an answer of its own.
  const named = id !== undefined && model.named.has(id) ? id : '';
  const key = JSON.stringify([actor.id, requirement.command, requirement.policy, argument, group, type, facet, named]);
  const known = model.answers.get(key);
  if (known) {
    return known;
  }
  const result = Effect.runSync(
    Check.check({
      principal: actor.principal,
      requirement,
      args: { [argument]: id ? Subject.object(spaceOf(group), id) : Subject.space(spaceOf(group)), type, facet },
      source: model.source,
      now: NOW,
    }),
  );
  model.answers.set(key, result);
  return result;
};

/** The target a part of an object is, for a check: what is written in the graph lies in the graph's own space. */
export const partTarget = (object: CompanyObject, part: Part): Target => {
  const [facet] = part.kind === 'facet' ? part.facets : [];
  return {
    group: part.resource ?? GRAPH,
    id: object.id,
    type: object.typename,
    ...(facet && { facet: facet.facet }),
  };
};

export const facetTarget = (object: CompanyObject, facet: MappedFacet): Target => ({
  group: facet.resource ?? GRAPH,
  id: object.id,
  type: object.typename,
  facet: facet.facet,
});

/** The grants an actor holds: those made out to it, and those of the groups it is a member of. */
export const holdingsOf = (model: AccessModel, actor: Actor): Holding[] => {
  const groups = new Set(groupsOf(actor).map(({ principal }) => principal));
  return model.grants.flatMap((grant) => {
    const entry = model.info.get(grant.id);
    return entry && (grant.audience === actor.principal || groups.has(grant.audience)) ? [{ ...entry, grant }] : [];
  });
};

/** The grants made out to a group, which each of its members holds. */
export const holdingsOfGroup = (model: AccessModel, { principal }: Group): Holding[] =>
  model.grants.flatMap((grant) => {
    const entry = model.info.get(grant.id);
    return entry && grant.audience === principal ? [{ ...entry, grant }] : [];
  });

/**
 * Whether the actor may read, or write, the target with the common data permissions. They govern a value the same way
 * whether it was written in the graph or read from a mount. Nobody, the reader nothing is withheld from, may do all.
 */
export const permits = (
  model: AccessModel,
  actor: Actor | undefined,
  mode: 'read' | 'write',
  target: Target,
): boolean => actor === undefined || Check.isAllowed(explain(model, actor, mode, target));

/** The package's answer for a read or a write of data: the chain of grants that allows it, or why none does. */
export const explain = (model: AccessModel, actor: Actor, mode: 'read' | 'write', target: Target): Check.Result => {
  const definition =
    mode === 'read' ? (target.facet ? ReadFacet : ReadObject) : target.facet ? WriteFacet : WriteObject;
  return check(model, actor, requirementOf(definition), target);
};

/** What the actor may read of an object, part by part and facet by facet. */
export const readAccess = (model: AccessModel, actor: Actor | undefined, object: CompanyObject): Access => ({
  part: (part) => permits(model, actor, 'read', partTarget(object, part)),
  facet: (_, facet) => permits(model, actor, 'read', facetTarget(object, facet)),
});
