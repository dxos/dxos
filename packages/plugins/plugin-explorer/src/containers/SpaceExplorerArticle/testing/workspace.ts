//
// Copyright 2026 DXOS.org
//

// What one workspace is: its systems with their rows, its types and facets, and who may do what with them. Everything
// else here works on this value alone, so that a workspace is a definition and no code of its own.

import * as Effect from 'effect/Effect';

import { type Obj, Type } from '@dxos/echo';
import { type Grant, Permission, type Principal } from '@dxos/permission';
import { type TagHue } from '@dxos/react-ui/Tag';

import { type Credential } from './credentials.ts';
import type * as Facet from './Facet.ts';
import type * as Gateway from './Gateway.ts';
import { identify } from './identity.ts';
import { type Assembled, type Key, type Mount, type MountSource, type Part, assemble } from './mapping.ts';
import { type Membership } from './membership.ts';
import { type Verb } from './verbs.ts';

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

/** A collection of actors and of other groups, owned by HALO and a principal of its own. */
export type Group = Membership & {
  name: string;
  description: string;
};

/** A thing a system grants access to: a repository, a channel, a team's issues, a pipeline, a table of people. */
export type Resource = {
  /** What a mapping says governs a row, such as `github:repo:3`. */
  id: string;
  name: string;
  /** The name of the mount, or `GRAPH`. */
  system: string;
  /** Typenames it is read by one at a time, so that a table added to it later is not read by default. */
  types?: readonly string[];
};

/** The resource that holds what is written in the graph itself, and the system it is of. */
export const GRAPH = 'graph';

/** What one group or actor was given of the services' resources. */
export type AccessEntry = {
  /** The id of a group or an actor. */
  holder: string;
  /** Resource ids it reads and does not write. */
  reads?: readonly string[];
  /** Resource ids it reads and writes. */
  writes?: readonly string[];
};

//
// Services.
//

/**
 * What a service's operations require of their caller. These are apart from the data permissions: a call that returns
 * data passes both checks, its own and that of the data.
 */
export type ServiceCalls = {
  /** Calls the operations of the service that change nothing. */
  read: Permission.Definition;
  /** Calls the operations of the service that change something. */
  write: Permission.Definition;
};

export const defineCalls = (service: string, label: string): ServiceCalls => ({
  read: Permission.define({ command: `/service/${service}/read`, name: `Call ${label}`, icon: 'ph--plug--regular' }),
  write: Permission.define({
    command: `/service/${service}/write`,
    name: `Call ${label} to change`,
    icon: 'ph--plugs-connected--regular',
  }),
});

/** What is said of a mounted system beside its mapping. */
export type Service = {
  /** The colour the system is marked with wherever it is named. */
  hue: TagHue;
  calls: ServiceCalls;
};

//
// The workspace.
//

/** What makes grants one by one, for those that no `AccessEntry` says. */
export type GrantMaker = {
  /** A grant the resource issues, as the owner of what is in it. */
  root: (
    scope: Scope,
    definitions: readonly Permission.Definition[],
    holder: Actor | Group,
  ) => Effect.Effect<Grant.Grant>;
  /** What a person lends an agent out of a grant they hold: fewer permissions, and for a week. */
  lend: (
    parent: Grant.Grant,
    by: Actor,
    to: Actor,
    definitions: readonly Permission.Definition[],
  ) => Effect.Effect<Grant.Grant | undefined>;
  /** What a reader of a resource holds: the data, and the calls of the system's operations. */
  reads: (resource: Resource) => readonly Permission.Definition[];
  /** The grant an `AccessEntry` came to; `part` is a typename or `CALLS` where the resource is read type by type. */
  given: (holder: string, resource: string, part?: string) => Grant.Grant | undefined;
};

/** The part of a resource read type by type that is no type: the calls of its system's operations. */
export const CALLS = 'calls';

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

/** An annotation, which is no facet, that a person put on an object. */
export type Mark = { typename: string; key: Key; annotate: (object: Obj.Mutable<Obj.Unknown>) => void };

/** Who may do what in a workspace, as HALO holds it. */
export type Halo = {
  actors: readonly Actor[];
  groups: readonly Group[];
  resources: readonly Resource[];
  access: readonly AccessEntry[];
  grants?: (workspace: Workspace, make: GrantMaker) => Effect.Effect<void>;
};

/** A workspace as it is written down. */
export type WorkspaceDefinition = {
  name: string;
  icon: string;
  /** The day the workspace is read on, so that no status or grant depends on the clock. */
  today: string;
  /** The object types and the relations. */
  types: readonly Type.AnyEntity[];
  facets: readonly Facet.Any[];
  /** By the name of the mount. */
  services: Readonly<Record<string, Service>>;
  /** The mounts with their rows. */
  sources: readonly MountSource[];
  /** What people wrote in the graph itself. */
  native?: readonly Part[];
  marks?: readonly Mark[];
  /** Made once the objects are, so that an actor may be one of them. */
  halo: Halo | ((objects: readonly WorkspaceObject[]) => Halo);
  credentials: readonly Credential[];
  operations: readonly Gateway.ServiceOperation[];
  /** Operations no service stands behind. */
  verbs?: readonly Verb[];
  /** What is said of a call that passed its checks, which no workspace here sends. */
  accepted: string;
};

/** An object of the workspace before anyone reads it: its parts, and the id it has in every reader's space. */
export type WorkspaceObject = Assembled & { id: Obj.ID };

/** A workspace with its objects made and what is looked up in it. */
export type Workspace = Omit<WorkspaceDefinition, 'halo' | 'native' | 'marks' | 'verbs'> &
  Halo & {
    marks: readonly Mark[];
    verbs: readonly Verb[];
    mounts: readonly Mount[];
    /** The types that are no relation. */
    objectTypes: readonly Type.AnyEntity[];
    /** Every object, assembled once, so that a grant can name one by id. */
    objects: readonly WorkspaceObject[];
    /** The systems that feed each type, by typename, as a short label. */
    sourceBadges: Readonly<Record<string, string>>;
    /** The object of a type that carries the key. */
    findObject: (typename: string, key: Key) => WorkspaceObject | undefined;
    /** The place of the object of that id in `objects`. */
    indexOf: (id: string | undefined) => number | undefined;
    findActor: (id: string | undefined) => Actor | undefined;
    findGroup: (id: string | undefined) => Group | undefined;
    findResource: (id: string) => Resource | undefined;
    /** The resources that hold some part of an object of the type, which are the scopes a reader of it needs. */
    resourcesOfType: (typename: string) => readonly string[];
    /** The type most of whose objects lie in a resource, which is where a link from a scope leads. */
    typeOfResource: (resource: string) => string | undefined;
  };

/** The mounts that feed a type: those that map a table to it and those that give it a facet. */
const mountsOfType = (mounts: readonly Mount[], typename: string): Mount[] =>
  mounts.filter(
    ({ types, facets = [] }) =>
      types.some((mapping) => mapping.typename === typename) ||
      types.some(({ relations = [] }) => relations.some((relation) => relation.typename === typename)) ||
      facets.some((mapping) => mapping.of === typename),
  );

/** The most systems a badge names before it only counts them, so that it fits beside the type's name. */
const MAX_NAMED_SOURCES = 1;

const finder = <T extends { id: string }>(entries: readonly T[]) => {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return (id: string | undefined): T | undefined => (id === undefined ? undefined : byId.get(id));
};

const textOf = (typename: string, { source, id }: Key): string => JSON.stringify([typename, source, id]);

/** Assembles a workspace: its rows become objects, each with its id. */
export const makeWorkspace = ({
  native = [],
  marks = [],
  verbs = [],
  halo: haloOf,
  ...definition
}: WorkspaceDefinition): Effect.Effect<Workspace> =>
  Effect.gen(function* () {
    const { types, sources } = definition;
    const mounts = sources.map(({ mount }) => mount);
    const objects = yield* Effect.forEach(assemble(sources, native), (object) =>
      identify(object).pipe(Effect.map((id): WorkspaceObject => ({ ...object, id }))),
    );
    const byKey = new Map<string, WorkspaceObject>();
    const typeResources = new Map<string, Set<string>>();
    const resourceTypes = new Map<string, Map<string, number>>();
    for (const object of objects) {
      const { typename, parts } = object;
      const own = typeResources.get(typename) ?? new Set<string>();
      typeResources.set(typename, own);
      const held = new Set<string>();
      for (const { kind, keys, resource = GRAPH, facets } of parts) {
        keys.forEach((key) => byKey.set(textOf(typename, key), object));
        if (kind !== 'facet') {
          own.add(resource);
        }
        held.add(resource);
        facets.forEach((facet) => facet.resource !== undefined && held.add(facet.resource));
      }
      for (const resource of held) {
        const counts = resourceTypes.get(resource) ?? new Map<string, number>();
        resourceTypes.set(resource, counts.set(typename, (counts.get(typename) ?? 0) + 1));
      }
    }
    const indexById = new Map<string, number>(objects.map(({ id }, index) => [id, index]));
    const halo = typeof haloOf === 'function' ? haloOf(objects) : haloOf;
    return {
      ...definition,
      ...halo,
      marks,
      verbs,
      mounts,
      objectTypes: types.filter((type) => Type.isObject(type)),
      objects,
      sourceBadges: Object.fromEntries(
        types.map((type) => {
          const typename = Type.getTypename(type);
          const feeding = mountsOfType(mounts, typename);
          return [
            typename,
            feeding.length > MAX_NAMED_SOURCES
              ? `${feeding.length} systems`
              : feeding.map(({ label }) => label).join(' + '),
          ];
        }),
      ),
      findObject: (typename, key) => byKey.get(textOf(typename, key)),
      indexOf: (id) => (id === undefined ? undefined : indexById.get(id)),
      findActor: finder(halo.actors),
      findGroup: finder(halo.groups),
      findResource: finder(halo.resources),
      resourcesOfType: (typename) => [...(typeResources.get(typename) ?? [])],
      typeOfResource: (resource) =>
        [...(resourceTypes.get(resource) ?? [])].sort(([, left], [, right]) => right - left)[0]?.[0],
    };
  });
