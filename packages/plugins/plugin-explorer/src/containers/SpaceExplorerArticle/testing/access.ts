//
// Copyright 2026 DXOS.org
//

// Who may read and write what of a workspace, as grants of @dxos/permission that its own `check` decides.
// A grant goes to an actor or to a group, and is on a resource: a thing a system grants access to, such as a repository,
// a channel, a pipeline or the compensation columns.

import * as Effect from 'effect/Effect';

import { Check, Grant, Permission, Policy, Principal, Requirement, Subject } from '@dxos/permission';

import { type Access, type KeyOrigin, type MappedFacet, type Part } from './mapping.ts';
import { actorsIn, groupSource, pathsFrom } from './membership.ts';
import {
  type Actor,
  CALLS,
  type GrantMaker,
  GRAPH,
  type Group,
  type Resource,
  type Scope,
  type Workspace,
  type WorkspaceObject,
} from './workspace.ts';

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

/** Whether the permission is one of the common data permissions, rather than one a service operation requires. */
export const isDataPermission = ({ command }: Permission.Definition): boolean => command.startsWith('/data/');

/** Whether holding the permission changes nothing. */
export const isReadPermission = ({ command }: Permission.Definition): boolean => /\/read(\/|$)/.test(command);

/** The role a signer must claim, though access has no roles. */
const MEMBER = 'member';

/** The groups an actor is in, directly or through other groups. */
export const groupsOf = ({ groups }: Workspace, { id }: Actor): Group[] => {
  const paths = pathsFrom(groups, id);
  return groups.filter((entry) => paths.has(entry.id));
};

/** The actors in a group, directly or through the groups in it. */
export const membersOf = ({ groups, findActor }: Workspace, { id }: Group): Actor[] =>
  actorsIn(groups, id).flatMap((member) => findActor(member) ?? []);

//
// Grants.
//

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

/** How long an agent holds what its person lends it. */
const AGENT_DAYS = 7;

export type AccessModel = {
  workspace: Workspace;
  grants: readonly Grant.Grant[];
  info: ReadonlyMap<string, GrantInfo>;
  source: Check.GrantSource;
  /** The time every check is made at, so that a grant's window does not depend on the clock. */
  now: number;
  /** The objects that some grant names one by one, which a remembered answer must tell apart. */
  named: ReadonlySet<string>;
  answers: Map<string, Check.Result>;
};

/** Every grant of a workspace, from what HALO holds of its groups and actors. */
export const buildAccess = Effect.fnUntraced(function* (workspace: Workspace) {
  const { groups, actors, services, findActor, findGroup, findResource } = workspace;
  const now = Date.parse(workspace.today);
  const grants: Grant.Grant[] = [];
  const info = new Map<string, GrantInfo>();
  const add = (grant: Grant.Grant, entry: GrantInfo): Grant.Grant => {
    grants.push(grant);
    info.set(grant.id, entry);
    return grant;
  };
  const permissions = (definitions: readonly Permission.Definition[], scope: Scope) =>
    definitions.map(({ command }) => Permission.make({ subject: subjectOf(scope), command, policy: policyOf(scope) }));

  const root: GrantMaker['root'] = Effect.fnUntraced(function* (scope, definitions, { principal }) {
    const grant = yield* Grant.make({
      issuer: Principal.space(spaceOf(scope.resource)),
      audience: principal,
      permissions: permissions(definitions, scope),
      delegable: true,
    });
    return add(grant, { scope, definitions, held: { kind: 'direct' } });
  });

  const lend: GrantMaker['lend'] = Effect.fnUntraced(function* (parent, by, to, definitions) {
    const held = info.get(parent.id);
    if (!held) {
      return undefined;
    }
    const viaGroup = groups.find(({ principal }) => principal === parent.audience)?.id;
    const grant = yield* Grant.attenuate(
      [parent],
      {
        audience: to.principal,
        permissions: permissions(definitions, held.scope).map(({ subject, command }) =>
          Permission.make({ subject, command }),
        ),
        expiresAt: Grant.inDays(AGENT_DAYS, now),
      },
      // The issuer of what is lent out of a group's grant is the group, so its signer says which member lent it.
      { now, ...(viaGroup && { signer: { did: by.principal, role: MEMBER } }) },
    ).pipe(Effect.orDie);
    return add(grant, {
      scope: held.scope,
      definitions,
      held: { kind: 'delegation', by: by.id, ...(viaGroup && { through: viaGroup }) },
    });
  });

  /** What a reader and a writer of a resource hold: the data, and the calls of the system's operations. */
  const callsOf = (system: string, effect: 'read' | 'write') =>
    system in services ? [services[system].calls[effect]] : [];
  const reads = ({ system }: Resource) => [ReadData, ...callsOf(system, 'read')];
  const writes = ({ system }: Resource) => [WriteData, ...callsOf(system, 'write')];

  const held = new Map<string, Grant.Grant>();
  const keyOf = (holder: string, id: string, part = '') => `${holder} ${id} ${part}`;
  for (const { holder: holderId, reads: read = [], writes: write = [] } of workspace.access) {
    const holder = findGroup(holderId) ?? findActor(holderId);
    for (const id of [...read, ...write]) {
      const entry = findResource(id);
      if (!holder || !entry) {
        return yield* Effect.die(new Error(`no ${holder ? `resource ${id}` : `group or actor ${holderId}`}`));
      }
      if (entry.types) {
        for (const typename of entry.types) {
          held.set(
            keyOf(holderId, id, typename),
            yield* root({ kind: 'type', resource: id, typename }, [ReadObject], holder),
          );
        }
        held.set(
          keyOf(holderId, id, CALLS),
          yield* root({ kind: 'resource', resource: id }, callsOf(entry.system, 'read'), holder),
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
  yield* (
    workspace.grants?.(workspace, {
      root,
      lend,
      reads,
      given: (holder, resource, part) => held.get(keyOf(holder, resource, part)),
    }) ?? Effect.void
  );

  const model: AccessModel = {
    workspace,
    grants,
    info,
    source: groupSource({ grants, groups, actors }),
    now,
    named: new Set([...info.values()].flatMap(({ scope }) => (scope.kind === 'object' ? [scope.object] : []))),
    answers: new Map(),
  };
  return model;
});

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
      now: model.now,
    }),
  );
  model.answers.set(key, result);
  return result;
};

/** The target a part of an object is, for a check: what is written in the graph is a resource of its own. */
export const partTarget = (object: WorkspaceObject, part: Part): Target => {
  const [facet] = part.kind === 'facet' ? part.facets : [];
  return {
    resource: part.resource ?? GRAPH,
    id: object.id,
    type: object.typename,
    ...(facet && { facet: facet.facet }),
  };
};

export const facetTarget = (object: WorkspaceObject, facet: MappedFacet): Target => ({
  resource: facet.resource ?? GRAPH,
  id: object.id,
  type: object.typename,
  facet: facet.facet,
});

const keyTarget = (object: WorkspaceObject, { resource }: KeyOrigin): Target => ({
  resource: resource ?? GRAPH,
  id: object.id,
  type: object.typename,
});

/** The grants an actor or a group holds: those made out to it, and those of the groups it is in. */
export const holdingsOf = (model: AccessModel, { id, principal }: Actor | Group): Holding[] => {
  const paths = pathsFrom(model.workspace.groups, id);
  const through = new Map(
    model.workspace.groups.flatMap((entry) => {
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
};

/** Who was given a resource, or a type or a facet of it, each once. A grant on one object gives one object alone, so it is not counted. */
export const holdersOf = (model: AccessModel, id: string): Holder[] => {
  const holders = new Map<string, Holder>();
  for (const grant of model.grants) {
    const entry = model.info.get(grant.id);
    const holds = ({ principal }: Actor | Group) => principal === grant.audience;
    const [group, actor] = [model.workspace.groups.find(holds), model.workspace.actors.find(holds)];
    const holder = group ?? actor;
    if (entry && holder && entry.scope.kind !== 'object' && entry.scope.resource === id) {
      holders.set(holder.id, { id: holder.id, group, actor });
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
export const readAccess = (model: AccessModel, actor: Actor | undefined, object: WorkspaceObject): Access => ({
  part: (part) => permits(model, actor, 'read', partTarget(object, part)),
  facet: (_, facet) => permits(model, actor, 'read', facetTarget(object, facet)),
  key: (_, key) => permits(model, actor, 'read', keyTarget(object, key)),
});
