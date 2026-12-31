//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// The gateway stands between callers and the five services, and is the only holder of their credentials. A method of
// a service is an operation that says what it requires of its caller; the gateway checks that before it calls.
// This check is apart from the data permissions that decide what of the graph an actor reads.

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN, Type } from '@dxos/echo';
import { Check, Requirement } from '@dxos/permission';
import { Person } from '@dxos/types';

import {
  type AccessModel,
  type Actor,
  type Group,
  SERVICE_PERMISSIONS,
  type ServiceName,
  check,
  explain as explainData,
} from './access.ts';
import { type Credential, CREDENTIALS, type CredentialStatus } from './credentials.ts';
import { type Mount } from './mapping.ts';
import { MOUNTS } from './mounts.ts';
import { Compensation, Team } from './types.ts';

/** A method of a service, called an operation though it does not stand alone. */
export type ServiceOperation = {
  /** The service, by key source. */
  service: string;
  mount: ServiceName;
  name: string;
  description: string;
  effect: 'read' | 'write';
  /** The argument that names what the call is about, which the requirements read their subject from. */
  argument: string;
  /** The start of the ids of the groups whose space the argument may lie in, such as `github:repo:`. */
  resources: string;
  /** The definition that carries the requirements, as any operation's does. */
  operation: Operation.Definition.Any;
  requires: readonly Requirement.Requirement[];
  /** The data the call returns or changes, where it is of one type or one facet of what the argument names. */
  data: { type?: string; facet?: string };
};

type Method = Pick<ServiceOperation, 'name' | 'description' | 'argument' | 'resources'> & {
  effect?: ServiceOperation['effect'];
  data?: ServiceOperation['data'];
};

const service = (mount: ServiceName, methods: readonly Method[]): ServiceOperation[] => {
  const source = MOUNTS.find(({ name }) => name === mount)?.source ?? mount;
  return methods.map(({ name, description, argument, resources, effect = 'read', data = {} }) => {
    const operation = Operation.make({
      meta: { key: DXN.make(`io.alienlabs.operation.${mount}.${name}`), name, description },
      input: Schema.Struct({ [argument]: Schema.String }),
      output: Schema.Unknown,
    }).pipe(
      Operation.requires(Requirement.make(SERVICE_PERMISSIONS[mount][effect], { subject: Requirement.arg(argument) })),
    );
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
      data,
    };
  });
};

const PERSON = Type.getTypename(Person.Person);
const TEAM = Type.getTypename(Team);

const OPERATIONS: readonly ServiceOperation[] = [
  ...service('directory', [
    {
      name: 'readPerson',
      description: 'Reads a person.',
      argument: 'directory',
      resources: 'directory:staff',
      data: { type: PERSON },
    },
    {
      name: 'readTeam',
      description: 'Reads a team.',
      argument: 'directory',
      resources: 'directory:staff',
      data: { type: TEAM },
    },
    {
      name: 'readCompensation',
      description: 'Reads what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      data: { type: PERSON, facet: Compensation.id },
    },
    {
      name: 'updateCompensation',
      description: 'Changes what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      effect: 'write',
      data: { type: PERSON, facet: Compensation.id },
    },
  ]),
  ...service('github', [
    { name: 'readRepo', description: 'Reads a repository.', argument: 'repo', resources: 'github:repo:' },
    {
      name: 'listPullRequests',
      description: 'Lists the pull requests of a repository.',
      argument: 'repo',
      resources: 'github:repo:',
    },
    {
      name: 'mergePullRequest',
      description: 'Merges a pull request.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
    },
    {
      name: 'commentOnIssue',
      description: 'Comments on an issue.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
    },
  ]),
  ...service('linear', [
    { name: 'listIssues', description: 'Lists the issues of a team.', argument: 'team', resources: 'linear:team:' },
    {
      name: 'updateIssue',
      description: 'Changes an issue.',
      argument: 'team',
      resources: 'linear:team:',
      effect: 'write',
    },
  ]),
  ...service('slack', [
    {
      name: 'readChannelHistory',
      description: 'Reads what was said in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
    },
    {
      name: 'postMessage',
      description: 'Says something in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
      effect: 'write',
    },
  ]),
  ...service('crm', [
    { name: 'readDeal', description: 'Reads a deal.', argument: 'pipeline', resources: 'crm:pipeline:' },
    {
      name: 'updateDealStage',
      description: 'Moves a deal to another stage.',
      argument: 'pipeline',
      resources: 'crm:pipeline:',
      effect: 'write',
    },
    { name: 'readCompany', description: 'Reads a company.', argument: 'accounts', resources: 'crm:accounts' },
  ]),
];

/** The operations of a service, by key source; of every service when none is named. */
export const operations = (source?: string): readonly ServiceOperation[] =>
  source === undefined ? OPERATIONS : OPERATIONS.filter((operation) => operation.service === source);

export const findOperation = (mount: string, name: string): ServiceOperation | undefined =>
  OPERATIONS.find((operation) => operation.mount === mount && operation.name === name);

/** The groups whose space an operation's argument may lie in. */
export const resourcesOf = (model: AccessModel, { resources }: ServiceOperation): Group[] =>
  model.groups.filter(({ id }) => id.startsWith(resources));

//
// Credentials. A mount names the one it is called with; nothing else refers to a credential.
//

/** What is known of every credential in the vault; the secrets themselves are not in this program. */
export const credentials = (): readonly Credential[] => CREDENTIALS;

/** The credential the gateway calls a mount's service with. */
export const credentialOf = ({ credential }: Pick<Mount, 'credential'>): Credential | undefined =>
  CREDENTIALS.find(({ id }) => id === credential);

/** The mounts the gateway calls with the credential. */
export const mountsOf = ({ id }: Credential): Mount[] => MOUNTS.filter(({ credential }) => credential === id);

/** Whether a mount can be read, which follows the credential it is called with. */
export type MountStatus = 'connected' | 'expiring' | 'disconnected';

const MOUNT_STATUS: Readonly<Record<CredentialStatus, MountStatus>> = {
  active: 'connected',
  expiring: 'expiring',
  expired: 'disconnected',
  revoked: 'disconnected',
};

export const status = (mount: Pick<Mount, 'credential'>): MountStatus => {
  const credential = credentialOf(mount);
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
export const explain = (model: AccessModel, caller: Actor, operation: ServiceOperation, resource: string): Call => {
  const requirements = operation.requires.map((requirement) => ({
    requirement,
    result: check(model, caller, requirement, { group: resource }, operation.argument),
  }));
  const data = explainData(model, caller, operation.effect, { group: resource, ...operation.data });
  const mount = MOUNTS.find(({ name }) => name === operation.mount);
  const answers = [...requirements.map(({ result }) => result), data];
  return {
    operation,
    requirements,
    data,
    permitted: answers.every(Check.isAllowed),
    answer: answers.find(Check.isDenied) ?? answers[0],
    status: mount ? status(mount) : 'disconnected',
  };
};

/** The same check as `invoke`, with no call. */
export const allowed = (model: AccessModel, caller: Actor, operation: ServiceOperation, resource: string): boolean => {
  const call = explain(model, caller, operation, resource);
  return call.permitted && call.status !== 'disconnected';
};

/** What `invoke` answers. No variant has a field for a credential. */
export type Outcome =
  | { _tag: 'Called'; service: string; operation: string; resource: string }
  | { _tag: 'Denied'; call: Call }
  | { _tag: 'Unavailable'; status: MountStatus };

/**
 * Calls an operation for a caller. The two checks come first; the credential is attached to the request the gateway makes
 * to the service, which this fixture has none of, and is in no input, output or error.
 */
export const invoke = (model: AccessModel, caller: Actor, operation: ServiceOperation, resource: string): Outcome => {
  const call = explain(model, caller, operation, resource);
  if (!call.permitted) {
    return { _tag: 'Denied', call };
  }
  if (call.status === 'disconnected') {
    return { _tag: 'Unavailable', status: call.status };
  }
  return { _tag: 'Called', service: operation.service, operation: operation.name, resource };
};
