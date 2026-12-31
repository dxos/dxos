//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// The gateway stands between callers and the five services, and is the only holder of their credentials. A method of
// a service is an operation that says what it requires of its caller; the gateway checks that before it calls.
// This check is apart from the data permissions that decide what of the graph an actor reads.

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN, type Obj, Ref, Type } from '@dxos/echo';
import { Check, Requirement } from '@dxos/permission';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import {
  type AccessModel,
  type Actor,
  type Resource,
  SERVICE_PERMISSIONS,
  type ServiceName,
  check,
  explain as explainData,
} from './access.ts';
import { COMPANY, type CompanyObject } from './company.ts';
import { type Credential, CREDENTIALS, type CredentialStatus } from './credentials.ts';
import type * as Facet from './Facet.ts';
import { type Mount } from './mapping.ts';
import { MOUNTS } from './mounts.ts';
import { Compensation, Deal, Pipeline, Team } from './types.ts';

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

type Method = Pick<ServiceOperation, 'name' | 'description' | 'argument' | 'resources'> & {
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

const service = (mount: ServiceName, methods: readonly Method[]): ServiceOperation[] => {
  const source = MOUNTS.find(({ name }) => name === mount)?.source ?? mount;
  return methods.map((method) => {
    const { name, description, argument, resources, input, about, gives, facet, effect = 'read' } = method;
    const definition = Operation.make({
      meta: {
        key: DXN.make(`io.alienlabs.operation.${mount}.${name}`),
        name,
        description,
        icon: effect === 'write' ? 'ph--pencil-simple--regular' : 'ph--eye--regular',
      },
      input: Schema.Struct(input),
      output: outputOf(method),
    }).pipe(
      Operation.requires(Requirement.make(SERVICE_PERMISSIONS[mount][effect], { subject: Requirement.arg(argument) })),
    );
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
};

const person = Ref.Ref(Person.Person);
const repo = Ref.Ref(Repo.Repo);
const team = Ref.Ref(Team);
const issue = Ref.Ref(Task.Task);
const channel = Ref.Ref(Channel.Channel);
const pipeline = Ref.Ref(Pipeline);
const deal = Ref.Ref(Deal);

const OPERATIONS: readonly ServiceOperation[] = [
  ...service('directory', [
    {
      name: 'readPerson',
      description: 'Reads a person.',
      argument: 'directory',
      resources: 'directory:staff',
      input: { directory: Schema.String, person },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
    },
    {
      name: 'readTeam',
      description: 'Reads a team.',
      argument: 'directory',
      resources: 'directory:staff',
      input: { directory: Schema.String, team },
      about: { argument: 'team', of: Team },
      gives: Team,
    },
    {
      name: 'readCompensation',
      description: 'Reads what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      input: { payroll: Schema.String, person },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: Compensation,
    },
    {
      name: 'updateCompensation',
      description: 'Changes what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      effect: 'write',
      input: { payroll: Schema.String, person, baseSalary: Schema.Number },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: Compensation,
    },
  ]),
  ...service('github', [
    {
      name: 'readRepo',
      description: 'Reads a repository.',
      argument: 'repo',
      resources: 'github:repo:',
      input: { repo },
      about: { argument: 'repo', of: Repo.Repo },
      gives: Repo.Repo,
    },
    {
      name: 'listPullRequests',
      description: 'Lists the pull requests of a repository.',
      argument: 'repo',
      resources: 'github:repo:',
      input: { repo },
      about: { argument: 'repo', of: Repo.Repo },
      gives: PullRequest.PullRequest,
      returns: 'list',
    },
    {
      name: 'mergePullRequest',
      description: 'Merges a pull request.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
      input: { repo, pullRequest: Ref.Ref(PullRequest.PullRequest) },
      about: { argument: 'pullRequest', of: PullRequest.PullRequest },
      gives: PullRequest.PullRequest,
    },
    {
      name: 'commentOnIssue',
      description: 'Comments on an issue.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
      input: { repo, issue, text: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
  ]),
  ...service('linear', [
    {
      name: 'listIssues',
      description: 'Lists the issues of a team.',
      argument: 'team',
      resources: 'linear:team:',
      input: { team },
      about: { argument: 'team', of: Team },
      gives: Task.Task,
      returns: 'list',
    },
    {
      name: 'updateIssue',
      description: 'Changes an issue.',
      argument: 'team',
      resources: 'linear:team:',
      effect: 'write',
      input: { team, issue, status: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
  ]),
  ...service('slack', [
    {
      name: 'readChannelHistory',
      description: 'Reads what was said in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
      input: { channel },
      about: { argument: 'channel', of: Channel.Channel },
      gives: Message.Message,
      returns: 'list',
    },
    {
      name: 'postMessage',
      description: 'Says something in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
      effect: 'write',
      input: { channel, text: Schema.String },
      about: { argument: 'channel', of: Channel.Channel },
      gives: Message.Message,
      returns: 'message',
    },
  ]),
  ...service('crm', [
    {
      name: 'readDeal',
      description: 'Reads a deal.',
      argument: 'pipeline',
      resources: 'crm:pipeline:',
      input: { pipeline, deal },
      about: { argument: 'deal', of: Deal },
      gives: Deal,
    },
    {
      name: 'updateDealStage',
      description: 'Moves a deal to another stage.',
      argument: 'pipeline',
      resources: 'crm:pipeline:',
      effect: 'write',
      input: { pipeline, deal, stage: Schema.String },
      about: { argument: 'deal', of: Deal },
      gives: Deal,
    },
    {
      name: 'readCompany',
      description: 'Reads a company.',
      argument: 'accounts',
      resources: 'crm:accounts',
      input: { accounts: Schema.String, company: Ref.Ref(Organization.Organization) },
      about: { argument: 'company', of: Organization.Organization },
      gives: Organization.Organization,
    },
  ]),
];

/** The operations of a service, by key source; of every service when none is named. */
export const operations = (source?: string): readonly ServiceOperation[] =>
  source === undefined ? OPERATIONS : OPERATIONS.filter((operation) => operation.service === source);

export const findOperation = (mount: string, name: string): ServiceOperation | undefined =>
  OPERATIONS.find((operation) => operation.mount === mount && operation.name === name);

/** The resources an operation's argument may name. */
export const resourcesOf = (model: AccessModel, { resources }: ServiceOperation): Resource[] =>
  model.resources.filter(({ id }) => id.startsWith(resources));

/** The resource of the operation's service that holds the object, or its facet; undefined where that service has none of it. */
export const resourceFor = ({ resources, data }: ServiceOperation, { parts }: CompanyObject): string | undefined =>
  parts
    .flatMap((part) =>
      data.facet
        ? part.facets.flatMap(({ facet, resource }) => (facet === data.facet ? [resource] : []))
        : part.kind === 'facet'
          ? []
          : [part.resource],
    )
    .find((resource) => resource?.startsWith(resources));

const BY_KEY = new Map(OPERATIONS.map((entry) => [String(entry.operation.meta.key), entry]));

/** The service operation a contributed definition is, by its key; undefined for one that no service offers. */
export const operationByKey = (key: string): ServiceOperation | undefined => BY_KEY.get(key);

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
export const explain = (
  model: AccessModel,
  caller: Actor,
  operation: ServiceOperation,
  resource: string,
  /** The object the call is made on, for a caller that may be given that one alone. */
  object?: CompanyObject,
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

const resultOf = ({ returns, data }: ServiceOperation, resource: string, object?: CompanyObject): Obj.ID[] => {
  switch (returns) {
    case 'list':
      return COMPANY.filter(
        ({ typename, parts }) => typename === data.type && parts.some((part) => part.resource === resource),
      ).map(({ id }) => id);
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
  object?: CompanyObject,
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
    objects: resultOf(operation, resource, object),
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
