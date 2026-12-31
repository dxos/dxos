//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// The gateway stands between callers and the services, and is the only holder of their credentials. A method of
// a service is an operation that says what it requires of its caller; the gateway checks that before it calls.
// This check is apart from the data permissions that decide what of the graph an actor reads.

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN, type Obj, Type } from '@dxos/echo';
import { Check, Requirement } from '@dxos/permission';

import { type AccessModel, check, explain as explainData } from './access.ts';
import { type Credential, type CredentialStatus } from './credentials.ts';
import type * as Facet from './Facet.ts';
import { type Mount } from './mapping.ts';
import { type Actor, type Resource, type ServiceCalls, type Workspace, type WorkspaceObject } from './workspace.ts';

/** A method of a service, called an operation though it does not stand alone. */
export type ServiceOperation = {
  /** The service, by key source. */
  service: string;
  /** The name of the mount. */
  mount: string;
  name: string;
  description: string;
  effect: 'read' | 'write';
  /** The argument that names what the call is about, which the requirements read their subject from. */
  argument: string;
  /** The start of the ids of the resources the argument may name, such as `github:repo:`. */
  resources: string;
  /** The definition that carries the requirements, as any operation's does. */
  operation: Operation.Definition.Any;
  requires: readonly Requirement.Requirement[];
  /** The data the call returns or changes: its type, and the facet where it is one facet alone. */
  data: { type: string; facet?: string };
  /** The argument that names the object the call is made on, and that object's type. */
  about: { argument: string; type: string };
  returns: Returns;
};

/** What a call gives: the object it is made on, a facet of it, those of a type in the resource, or a new message. */
export type Returns = 'object' | 'facet' | 'list' | 'message';

/** A method as a workspace writes it down. */
export type Method = Pick<ServiceOperation, 'name' | 'description' | 'argument' | 'resources'> & {
  effect?: ServiceOperation['effect'];
  /** Every argument, the one that names the resource among them. */
  input: Facet.Fields;
  about: { argument: string; of: Type.AnyEntity };
  /** The type of what the call gives. */
  gives: Type.AnyObj;
  facet?: { id: string; fields: Facet.Fields };
  returns?: Returns;
};

const outputOf = ({ gives, facet, returns }: Method) => {
  if (facet) {
    return Schema.Struct(facet.fields);
  }
  const schema = Type.getSchema(gives);
  return returns === 'list' ? Schema.Array(schema) : schema;
};

export type DefineProps = {
  /** The start of the keys, such as `io.alienlabs.operation`. */
  namespace: string;
  mount: Pick<Mount, 'name' | 'source'>;
  calls: ServiceCalls;
  methods: readonly Method[];
};

/** Declares the operations of a service, each with what it requires of its caller. */
export const define = ({
  namespace,
  mount: { name: mount, source },
  calls,
  methods,
}: DefineProps): ServiceOperation[] =>
  methods.map((method) => {
    const { name, description, argument, resources, input, about, gives, facet, effect = 'read' } = method;
    const definition = Operation.make({
      meta: {
        key: DXN.make(`${namespace}.${mount}.${name}`),
        name,
        description,
        icon: effect === 'write' ? 'ph--pencil-simple--regular' : 'ph--eye--regular',
      },
      input: Schema.Struct(input),
      output: outputOf(method),
    }).pipe(Operation.requires(Requirement.make(calls[effect], { subject: Requirement.arg(argument) })));
    // The data says what a read would, so only an operation that changes something is one for people to choose.
    const operation = effect === 'write' ? definition.pipe(Operation.visible) : definition;
    return {
      service: source,
      mount,
      name,
      description,
      effect,
      argument,
      resources,
      operation,
      requires: Operation.getRequirements(operation),
      data: { type: Type.getTypename(gives), ...(facet && { facet: facet.id }) },
      about: { argument: about.argument, type: Type.getTypename(about.of) },
      returns: method.returns ?? (facet ? 'facet' : 'object'),
    };
  });

/** The operations of a service, by key source; of every service when none is named. */
export const operations = ({ operations }: Workspace, source?: string): readonly ServiceOperation[] =>
  source === undefined ? operations : operations.filter((operation) => operation.service === source);

export const findOperation = ({ operations }: Workspace, mount: string, name: string): ServiceOperation | undefined =>
  operations.find((operation) => operation.mount === mount && operation.name === name);

/** The resources an operation's argument may name. */
export const resourcesOf = (model: AccessModel, { resources }: ServiceOperation): Resource[] =>
  model.workspace.resources.filter(({ id }) => id.startsWith(resources));

/** The resource of the operation's service that holds the object, or its facet; undefined where that service has none of it. */
export const resourceFor = ({ resources, data }: ServiceOperation, { parts }: WorkspaceObject): string | undefined =>
  parts
    .flatMap((part) =>
      data.facet
        ? part.facets.flatMap(({ facet, resource }) => (facet === data.facet ? [resource] : []))
        : part.kind === 'facet'
          ? []
          : [part.resource],
    )
    .find((resource) => resource?.startsWith(resources));

/** The service operation a contributed definition is, by its key; undefined for one that no service offers. */
export const operationByKey = ({ operations }: Workspace, key: string): ServiceOperation | undefined =>
  operations.find(({ operation }) => String(operation.meta.key) === key);

//
// Credentials. A mount names the one it is called with; nothing else refers to a credential.
//

/** The credential the gateway calls a mount's service with. */
export const credentialOf = (
  { credentials }: Workspace,
  { credential }: Pick<Mount, 'credential'>,
): Credential | undefined => credentials.find(({ id }) => id === credential);

/** The mounts the gateway calls with the credential. */
export const mountsOf = ({ mounts }: Workspace, { id }: Credential): Mount[] =>
  mounts.filter(({ credential }) => credential === id);

/** Whether a mount can be read, which follows the credential it is called with. */
export type MountStatus = 'connected' | 'expiring' | 'disconnected';

const MOUNT_STATUS: Readonly<Record<CredentialStatus, MountStatus>> = {
  active: 'connected',
  expiring: 'expiring',
  expired: 'disconnected',
  revoked: 'disconnected',
};

export const status = (workspace: Workspace, mount: Pick<Mount, 'credential'>): MountStatus => {
  const credential = credentialOf(workspace, mount);
  return credential ? MOUNT_STATUS[credential.status] : 'disconnected';
};

//
// Calls.
//

/** How a call would go: the two checks the permission package makes for the caller, each apart from the other. */
export type Call = {
  operation: ServiceOperation;
  /** What the operation requires of its caller, each with the answer. */
  requirements: readonly { requirement: Requirement.Requirement; result: Check.Result }[];
  /** Whether the caller may read, or write, the data the call returns or changes: the common data permissions. */
  data: Check.Result;
  /** Whether the caller passes both checks. */
  permitted: boolean;
  /** The first answer that refuses the call, or the one that allows the operation. */
  answer: Check.Result;
  /** Whether the gateway has a credential the service still takes. */
  status: MountStatus;
};

/** What the gateway decides before a call: the operation's requirements, and then the data permissions. */
export const explain = (
  model: AccessModel,
  caller: Actor,
  operation: ServiceOperation,
  resource: string,
  /** The object the call is made on, for a caller that may be given that one alone. */
  object?: WorkspaceObject,
): Call => {
  const requirements = operation.requires.map((requirement) => ({
    requirement,
    result: check(model, caller, requirement, { resource }, operation.argument),
  }));
  const data = explainData(model, caller, operation.effect, {
    resource,
    ...operation.data,
    ...(object?.typename === operation.data.type && { id: object.id }),
  });
  const mount = model.workspace.mounts.find(({ name }) => name === operation.mount);
  const answers = [...requirements.map(({ result }) => result), data];
  return {
    operation,
    requirements,
    data,
    permitted: answers.every(Check.isAllowed),
    answer: answers.find(Check.isDenied) ?? answers[0],
    status: mount ? status(model.workspace, mount) : 'disconnected',
  };
};

/** The same check as `invoke`, with no call. */
export const allowed = (model: AccessModel, caller: Actor, operation: ServiceOperation, resource: string): boolean => {
  const call = explain(model, caller, operation, resource);
  return call.permitted && call.status !== 'disconnected';
};

/** What `invoke` answers. No variant has a field for a credential. */
export type Outcome =
  | {
      _tag: 'Called';
      service: string;
      operation: string;
      resource: string;
      /** The ids of the objects the call gives. */
      objects: readonly Obj.ID[];
    }
  | { _tag: 'Denied'; call: Call }
  | { _tag: 'Unavailable'; status: MountStatus };

const resultOf = (
  { objects }: Workspace,
  { returns, data }: ServiceOperation,
  resource: string,
  object?: WorkspaceObject,
): Obj.ID[] => {
  switch (returns) {
    case 'list':
      return objects
        .filter(({ typename, parts }) => typename === data.type && parts.some((part) => part.resource === resource))
        .map(({ id }) => id);
    case 'message':
      return [];
    default:
      return object ? [object.id] : [];
  }
};

/**
 * Calls an operation for a caller. The two checks come first; the credential is attached to the request the gateway makes
 * to the service, which this fixture has none of, and is in no input, output or error. A write changes nothing here.
 */
export const invoke = (
  model: AccessModel,
  caller: Actor,
  operation: ServiceOperation,
  resource: string,
  object?: WorkspaceObject,
): Outcome => {
  const call = explain(model, caller, operation, resource, object);
  if (!call.permitted) {
    return { _tag: 'Denied', call };
  }
  if (call.status === 'disconnected') {
    return { _tag: 'Unavailable', status: call.status };
  }
  return {
    _tag: 'Called',
    service: operation.service,
    operation: operation.name,
    resource,
    objects: resultOf(model.workspace, operation, resource, object),
  };
};

/** Why a call was not made, in a sentence. */
export const describeOutcome = (outcome: Exclude<Outcome, { _tag: 'Called' }>): string => {
  if (outcome._tag === 'Unavailable') {
    return 'The service is unavailable';
  }
  const { answer, requirements, operation } = outcome.call;
  const reason = Check.isDenied(answer) ? Check.describeReason(answer.reason) : '';
  return requirements.every(({ result }) => Check.isAllowed(result))
    ? `The call is allowed, the data is not (/data/${operation.effect}): ${reason}`
    : reason;
};
