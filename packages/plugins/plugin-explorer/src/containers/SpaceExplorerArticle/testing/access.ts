//
// Copyright 2026 DXOS.org
//

// Who may read and write what of the company, as grants of @dxos/permission that its own `check` decides.
// A grant goes to an actor or to a group, and is on a resource: a thing a system grants access to, such as a repository,
// a channel, a pipeline or the compensation columns.

import * as Effect from 'effect/Effect';

import { type Obj, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Check, Grant, Permission, Policy, Principal, Requirement, Subject } from '@dxos/permission';
import { Person } from '@dxos/types';

import { type CompanyObject, findObject } from './company.ts';
import { TODAY } from './credentials.ts';
import {
  CRM_PIPELINES,
  DIRECTORY_PEOPLE,
  GITHUB_ORGS,
  GITHUB_REPOSITORIES,
  LINEAR_TEAMS,
  SLACK_CHANNELS,
} from './data.ts';
import { ACCESS, type Group, GROUPS } from './halo.ts';
import { type Access, type MappedFacet, type Part } from './mapping.ts';
import { actorsIn, groupSource, pathsFrom } from './membership.ts';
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
// Actors, groups and resources.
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

const groupById = new Map(GROUPS.map((entry) => [entry.id, entry]));

export const findGroup = (id: string | undefined): Group | undefined => (id ? groupById.get(id) : undefined);

/** A thing a system grants access to: a repository, a channel, a team's issues, a pipeline, a table of people. */
export type Resource = {
  /** What a mapping says governs a row, such as `github:repo:3`. */
  id: string;
  name: string;
  system: SystemName;
};

/** The resource that holds what is written in the graph itself. */
export const GRAPH = 'graph';
const STAFF = 'directory:staff';
const HR = 'directory:hr';

const resource = (id: string, name: string, system: SystemName): Resource => ({ id, name, system });

export const RESOURCES: readonly Resource[] = [
  resource(GRAPH, 'Alien Labs graph', 'graph'),
  resource(STAFF, 'Staff directory', 'directory'),
  resource(HR, 'Payroll', 'directory'),
  ...GITHUB_ORGS.map(({ login, name }) => resource(`github:org:${login}`, `${name} organization`, 'github')),
  resource('github:users', 'GitHub members', 'github'),
  ...GITHUB_REPOSITORIES.map(({ id, orgLogin, name }) =>
    resource(`github:repo:${id}`, `${orgLogin}/${name}`, 'github'),
  ),
  resource('linear:users', 'Linear members', 'linear'),
  ...LINEAR_TEAMS.map(({ id, key, name }) => resource(`linear:team:${id}`, `${key} · ${name}`, 'linear')),
  resource('slack:users', 'Slack members', 'slack'),
  ...SLACK_CHANNELS.map(({ id, name }) => resource(`slack:channel:${id}`, `#${name}`, 'slack')),
  resource('crm:users', 'CRM users', 'crm'),
  resource('crm:accounts', 'Companies and contacts', 'crm'),
  ...CRM_PIPELINES.map(({ id, name }) => resource(`crm:pipeline:${id}`, `${name} pipeline`, 'crm')),
];

const resourceById = new Map(RESOURCES.map((entry) => [entry.id, entry]));

export const findResource = (id: string): Resource | undefined => resourceById.get(id);

/** The role a signer must claim, though access has no roles. */
const MEMBER = 'member';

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

/** The groups an actor is in, directly or through other groups. */
export const groupsOf = ({ id }: Actor): Group[] => {
  const paths = pathsFrom(GROUPS, id);
  return GROUPS.filter((entry) => paths.has(entry.id));
};

/** The actors in a group, directly or through the groups in it. */
export const membersOf = ({ id }: Group): Actor[] => actorsIn(GROUPS, id).flatMap((member) => findActor(member) ?? []);

//
// Scopes and grants.
//

/** What a grant is about. Every scope lies in one resource, given by its id. */
export type Scope =
  /** Everything of the resource: its objects and facets. */
  | { kind: 'resource'; resource: string }
  /** The objects of one type in the resource. */
  | { kind: 'type'; resource: string; typename: string }
  /** One facet, of every object in the resource. */
  | { kind: 'facet'; resource: string; facet: string }
  /** One object, or one facet of it. */
  | { kind: 'object'; resource: string; object: Obj.ID; facet?: string };

/** How an actor or a group comes to hold a grant. */
export type Held =
  | { kind: 'direct' }
  /** By the groups it is in: the one it is a direct member of first, and the one the grant is made out to last. */
  | { kind: 'group'; path: readonly string[] }
  /** Given by another actor out of what they hold, directly or through the group the grant was made out to. */
  | { kind: 'delegation'; by: string; through?: string };

/** What is known of a grant beside its payload: the package's `meta` is untyped, so it is kept here. */
export type GrantInfo = {
  scope: Scope;
  definitions: readonly Permission.Definition[];
  /** How the one the grant is made out to holds it. */
  held: Exclude<Held, { kind: 'group' }>;
};

/** A grant as one actor or group holds it. */
export type Holding = Omit<GrantInfo, 'held'> & { grant: Grant.Grant; held: Held };

const PERSON = Type.getTypename(Person.Person);

/**
 * The space a resource is in a subject. The package's subjects are spaces and the objects in them, and a resource is what
 * contains objects here, so it takes the place of the space.
 */
const spaceOf = (resource: string): string => resource.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const subjectOf = (scope: Scope): Subject.Subject =>
  scope.kind === 'object'
    ? Subject.object(spaceOf(scope.resource), scope.object)
    : Subject.space(spaceOf(scope.resource));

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
  resources: readonly Resource[];
  grants: readonly Grant.Grant[];
  info: ReadonlyMap<string, GrantInfo>;
  source: Check.GrantSource;
  /** The objects that some grant names one by one, which a remembered answer must tell apart. */
  named: ReadonlySet<string>;
  answers: Map<string, Check.Result>;
};

/** Every grant of the company, from what HALO holds of its groups and actors. */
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

  /** A grant the resource issues, as the owner of what is in it. */
  const root = Effect.fnUntraced(function* (
    scope: Scope,
    definitions: readonly Permission.Definition[],
    { principal }: Actor | Group,
  ) {
    const grant = yield* Grant.make({
      issuer: Principal.space(spaceOf(scope.resource)),
      audience: principal,
      permissions: permissions(definitions, scope),
      delegable: true,
    });
    return add(grant, { scope, definitions, held: { kind: 'direct' } });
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
    const viaGroup = GROUPS.find(({ principal }) => principal === parent.audience)?.id;
    const grant = yield* Grant.attenuate(
      [parent],
      {
        audience: to.principal,
        permissions: permissions(definitions, held.scope).map(({ subject, command }) =>
          Permission.make({ subject, command }),
        ),
        expiresAt: Grant.inDays(AGENT_DAYS, NOW),
      },
      // The issuer of what is lent out of a group's grant is the group, so its signer says which member lent it.
      { now: NOW, ...(viaGroup && { signer: { did: by.principal, role: MEMBER } }) },
    ).pipe(Effect.orDie);
    return add(grant, {
      scope: held.scope,
      definitions,
      held: { kind: 'delegation', by: by.id, ...(viaGroup && { through: viaGroup }) },
    });
  });

  /** What a reader and a writer of a resource hold: the data, and the calls of the system's operations. */
  const reads = ({ system }: Resource) => [ReadData, ...(isService(system) ? [SERVICE_PERMISSIONS[system].read] : [])];
  const writes = ({ system }: Resource) => [
    WriteData,
    ...(isService(system) ? [SERVICE_PERMISSIONS[system].write] : []),
  ];

  const held = new Map<string, Grant.Grant>();
  const keyOf = (holder: string, id: string, part = '') => `${holder} ${id} ${part}`;
  for (const { holder: holderId, reads: read = [], writes: write = [] } of ACCESS) {
    const holder = findGroup(holderId) ?? findActor(holderId);
    for (const id of [...read, ...write]) {
      const entry = findResource(id);
      if (!holder || !entry) {
        return yield* Effect.die(new Error(`no ${holder ? `resource ${id}` : `group or actor ${holderId}`}`));
      }
      if (id === STAFF) {
        // The directory is read type by type, so that a table added to it later is not read by default.
        held.set(
          keyOf(holderId, id, 'people'),
          yield* root({ kind: 'type', resource: id, typename: PERSON }, [ReadObject], holder),
        );
        yield* root({ kind: 'type', resource: id, typename: Type.getTypename(Team) }, [ReadObject], holder);
        held.set(
          keyOf(holderId, id, 'calls'),
          yield* root({ kind: 'resource', resource: id }, [SERVICE_PERMISSIONS.directory.read], holder),
        );
      } else {
        held.set(
          keyOf(holderId, id),
          yield* root(
            { kind: 'resource', resource: id },
            [...reads(entry), ...(write.includes(id) ? writes(entry) : [])],
            holder,
          ),
        );
      }
    }
  }

  // Each person reads their own pay, which is a grant on one object.
  const own = new Map<string, Grant.Grant>();
  for (const actor of ACTORS) {
    const object = findObject(PERSON, { source: DIRECTORY_SOURCE, id: actor.id });
    if (object) {
      own.set(
        actor.id,
        yield* root({ kind: 'object', resource: HR, object: object.id, facet: Compensation.id }, [ReadFacet], actor),
      );
    }
  }

  // The services hold what they were given one by one; they are in no group.
  const sync = actorById.get(GITHUB_SYNC);
  const payroll = actorById.get(PAYROLL);
  if (sync) {
    for (const entry of RESOURCES.filter(({ system }) => system === 'github')) {
      yield* root({ kind: 'resource', resource: entry.id }, reads(entry), sync);
    }
  }
  if (payroll) {
    yield* root({ kind: 'type', resource: STAFF, typename: PERSON }, [ReadObject], payroll);
    yield* root({ kind: 'facet', resource: HR, facet: Compensation.id }, [ReadFacet], payroll);
    yield* root({ kind: 'resource', resource: STAFF }, [SERVICE_PERMISSIONS.directory.read], payroll);
    yield* root({ kind: 'resource', resource: HR }, [SERVICE_PERMISSIONS.directory.read], payroll);
  }

  // The agent holds only what its person lent it, read-only.
  const agent = actorById.get(AGENT);
  const lender = agent?.actsFor ? actorById.get(agent.actsFor) : undefined;
  if (agent && lender) {
    const CRM_READ = [ReadData, SERVICE_PERMISSIONS.crm.read];
    const lent: readonly (readonly [Grant.Grant | undefined, readonly Permission.Definition[]])[] = [
      [held.get(keyOf('everyone', STAFF, 'people')), [ReadObject]],
      [held.get(keyOf('everyone', STAFF, 'calls')), [SERVICE_PERMISSIONS.directory.read]],
      [held.get(keyOf('everyone', 'crm:accounts')), CRM_READ],
      [held.get(keyOf('everyone', 'crm:users')), CRM_READ],
      [held.get(keyOf('deal-desk', 'crm:pipeline:pl_enterprise')), CRM_READ],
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
    resources: RESOURCES,
    grants,
    info,
    source: groupSource({ grants, groups: GROUPS, actors: ACTORS }),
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

/** What a check is about: an object in a resource. */
export type Target = {
  resource: string;
  /** The id of the object; the whole resource when absent. */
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
  { resource, id, type, facet }: Target,
  argument: string = SUBJECT,
): Check.Result => {
  // Only an object some grant names needs an answer of its own.
  const named = id !== undefined && model.named.has(id) ? id : '';
  const key = JSON.stringify([
    actor.id,
    requirement.command,
    requirement.policy,
    argument,
    resource,
    type,
    facet,
    named,
  ]);
  const known = model.answers.get(key);
  if (known) {
    return known;
  }
  const result = Effect.runSync(
    Check.check({
      principal: actor.principal,
      requirement,
      args: {
        [argument]: id ? Subject.object(spaceOf(resource), id) : Subject.space(spaceOf(resource)),
        type,
        facet,
      },
      source: model.source,
      now: NOW,
    }),
  );
  model.answers.set(key, result);
  return result;
};

/** The target a part of an object is, for a check: what is written in the graph is a resource of its own. */
export const partTarget = (object: CompanyObject, part: Part): Target => {
  const [facet] = part.kind === 'facet' ? part.facets : [];
  return {
    resource: part.resource ?? GRAPH,
    id: object.id,
    type: object.typename,
    ...(facet && { facet: facet.facet }),
  };
};

export const facetTarget = (object: CompanyObject, facet: MappedFacet): Target => ({
  resource: facet.resource ?? GRAPH,
  id: object.id,
  type: object.typename,
  facet: facet.facet,
});

/** The grants an actor or a group holds: those made out to it, and those of the groups it is in. */
export const holdingsOf = (model: AccessModel, { id, principal }: Actor | Group): Holding[] => {
  const paths = pathsFrom(model.groups, id);
  const through = new Map(
    model.groups.flatMap((entry) => {
      const path = paths.get(entry.id);
      return path ? [[entry.principal, path] as const] : [];
    }),
  );
  return model.grants.flatMap((grant) => {
    const entry = model.info.get(grant.id);
    const path = through.get(grant.audience);
    if (!entry || (grant.audience !== principal && !path)) {
      return [];
    }
    return [{ ...entry, grant, ...(path && { held: { kind: 'group' as const, path } }) }];
  });
};

/** One that grants on a resource were made out to, and what it may do there. */
export type Holder = {
  /** The id of the group or actor. */
  id: string;
  group?: Group;
  actor?: Actor;
  writes: boolean;
};

/** Who was given a resource, or a type or a facet of it, each once. A grant on one object gives one object alone, so it is not counted. */
export const holdersOf = (model: AccessModel, id: string): Holder[] => {
  const holders = new Map<string, Holder>();
  for (const grant of model.grants) {
    const entry = model.info.get(grant.id);
    const holds = ({ principal }: Actor | Group) => principal === grant.audience;
    const [group, actor] = [model.groups.find(holds), model.actors.find(holds)];
    const holder = group ?? actor;
    if (entry && holder && entry.scope.kind !== 'object' && entry.scope.resource === id) {
      const writes =
        (holders.get(holder.id)?.writes ?? false) || entry.definitions.some((one) => !isReadPermission(one));
      holders.set(holder.id, { id: holder.id, group, actor, writes });
    }
  }
  return [...holders.values()];
};

/** A grant as the actor holds it; undefined where it does not. */
export const holdingOf = (model: AccessModel, actor: Actor, grant: Grant.Grant): Holding | undefined =>
  holdingsOf(model, actor).find((holding) => holding.grant.id === grant.id);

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
