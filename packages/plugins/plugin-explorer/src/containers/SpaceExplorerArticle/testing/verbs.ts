//
// Copyright 2026 DXOS.org
//

// Operations that no service stands behind: what may be done with an object that reading and writing its data does not
// already do. Three are the repo's own definitions; the others are the story's.

import * as Schema from 'effect/Schema';

import * as DelegationSkill from '@dxos/assistant-toolkit/DelegationSkill';
import * as Operation from '@dxos/compute/Operation';
import { DXN, Obj, Ref, Type } from '@dxos/echo';
import { Check, type Permission, Requirement } from '@dxos/permission';
import * as CrmOperation from '@dxos/plugin-crm/CrmOperation';
import { Message, Organization, Person, PullRequest, Task } from '@dxos/types';

import { type AccessModel, type Actor, WriteObject, check, partTarget } from './access.ts';
import { type CompanyObject } from './company.ts';
import { TODAY } from './credentials.ts';
import { Deal } from './types.ts';

/** An operation on an object of the graph, which no service and no credential stands behind. */
export type Verb = {
  operation: Operation.Definition.Any;
  /** The argument that names the object it is done to, and that object's type. */
  about: { argument: string; type: string };
  /** What the demo gives in place of the work; absent where it gives nothing. */
  give?: (object: Obj.Unknown, input: unknown, caller: Actor) => unknown;
};

/** The value of an argument of a call; undefined where the input has none. */
export const argumentOf = (input: unknown, name: string): unknown =>
  typeof input === 'object' && input !== null ? Reflect.get(input, name) : undefined;

type OwnProps = {
  name: string;
  title: string;
  description: string;
  icon: string;
  about: { argument: string; of: Type.AnyEntity };
  input: Schema.Codec<any, any, never, never>;
  output: Schema.Codec<any, any, never, never>;
  /** What the caller must be allowed on the object. */
  needs?: Permission.Definition;
  give: NonNullable<Verb['give']>;
};

const own = ({ name, title, description, icon, about, input, output, needs, give }: OwnProps): Verb => {
  const operation = Operation.make({
    meta: { key: DXN.make(`io.alienlabs.operation.graph.${name}`), name: title, description, icon },
    input,
    output,
  }).pipe(Operation.visible);
  return {
    operation: needs
      ? operation.pipe(Operation.requires(Requirement.make(needs, { subject: Requirement.arg(about.argument) })))
      : operation,
    about: { argument: about.argument, type: Type.getTypename(about.of) },
    give,
  };
};

/** One of the repo's own definitions, which its plugin keeps out of the lists people choose from and the story shows. */
const existing = (operation: Operation.Definition.Any, argument: string, of: Type.AnyEntity): Verb => ({
  operation: operation.pipe(Operation.visible),
  about: { argument, type: Type.getTypename(of) },
});

const person = Ref.Ref(Person.Person);

export const VERBS: readonly Verb[] = [
  existing(CrmOperation.ResearchPerson, 'subject', Person.Person),
  existing(CrmOperation.ResearchOrganization, 'subject', Organization.Organization),
  existing(DelegationSkill.Operations.SessionDelegate, 'task', Task.Task),
  own({
    name: 'summarizeOpenWork',
    title: 'Summarize open work',
    description: 'Says what a person has in hand, from the tasks and pull requests that name them.',
    icon: 'ph--text-align-left--regular',
    about: { argument: 'person', of: Person.Person },
    input: Schema.Struct({ person }),
    output: Schema.String,
    give: (object) => `Open work of ${Obj.getLabel(object) ?? 'this person'}`,
  }),
  own({
    name: 'scheduleOneToOne',
    title: 'Schedule a one-to-one',
    description: 'Finds a time that suits the caller and a person.',
    icon: 'ph--calendar-plus--regular',
    about: { argument: 'person', of: Person.Person },
    input: Schema.Struct({ person, minutes: Schema.optional(Schema.Number) }),
    output: Schema.Struct({ at: Schema.String }),
    give: () => ({ at: new Date(TODAY).toISOString() }),
  }),
  own({
    name: 'assignTask',
    title: 'Assign',
    description: 'Gives a task to a person.',
    icon: 'ph--user-plus--regular',
    about: { argument: 'task', of: Task.Task },
    input: Schema.Struct({ task: Ref.Ref(Task.Task), assignee: person }),
    output: Type.getSchema(Task.Task),
    needs: WriteObject,
    give: (object) => object,
  }),
  own({
    name: 'splitTask',
    title: 'Split into subtasks',
    description: 'Proposes the smaller tasks that a task comes to.',
    icon: 'ph--git-fork--regular',
    about: { argument: 'task', of: Task.Task },
    input: Schema.Struct({ task: Ref.Ref(Task.Task) }),
    output: Schema.Array(Type.getSchema(Task.Task)),
    needs: WriteObject,
    give: () => [],
  }),
  own({
    name: 'draftRenewal',
    title: 'Draft renewal',
    description: 'Writes a first draft of the offer that renews a deal.',
    icon: 'ph--file-text--regular',
    about: { argument: 'deal', of: Deal },
    input: Schema.Struct({ deal: Ref.Ref(Deal), months: Schema.optional(Schema.Number) }),
    output: Schema.String,
    give: (object) => `Renewal of ${Obj.getLabel(object) ?? 'this deal'}`,
  }),
  own({
    name: 'requestReview',
    title: 'Request review',
    description: 'Asks a person to review a pull request.',
    icon: 'ph--eyes--regular',
    about: { argument: 'pullRequest', of: PullRequest.PullRequest },
    input: Schema.Struct({ pullRequest: Ref.Ref(PullRequest.PullRequest), reviewer: person }),
    output: Type.getSchema(PullRequest.PullRequest),
    needs: WriteObject,
    give: (object) => object,
  }),
  own({
    name: 'makeTask',
    title: 'Make a task',
    description: 'Turns what a message asks for into a task.',
    icon: 'ph--check-square--regular',
    about: { argument: 'message', of: Message.Message },
    input: Schema.Struct({ message: Ref.Ref(Message.Message) }),
    output: Type.getSchema(Task.Task),
    give: (object) => Task.make({ title: Obj.getLabel(object) ?? 'Follow up on a message' }),
  }),
  own({
    name: 'draftReply',
    title: 'Draft a reply',
    description: 'Writes an answer to a message for the caller to send.',
    icon: 'ph--arrow-bend-up-left--regular',
    about: { argument: 'message', of: Message.Message },
    input: Schema.Struct({ message: Ref.Ref(Message.Message), text: Schema.optional(Schema.String) }),
    output: Type.getSchema(Message.Message),
    give: (_, input, { name }) => makeMessage(name, input),
  }),
];

/** A message of the caller's with the text that was given, which is in no feed. */
export const makeMessage = (sender: string, input: unknown): Message.Message => {
  const text = argumentOf(input, 'text');
  return Obj.make(Message.Message, {
    created: new Date(TODAY).toISOString(),
    sender: { name: sender },
    blocks: [{ _tag: 'text', text: typeof text === 'string' ? text : '' }],
  });
};

const BY_KEY = new Map(VERBS.map((verb) => [String(verb.operation.meta.key), verb]));

/** The operation of the graph a contributed definition is, by its key. */
export const verbByKey = (key: string): Verb | undefined => BY_KEY.get(key);

/** Whether the caller may do it to the object: what the definition requires, asked of the system the object came from. */
export const explainVerb = (
  model: AccessModel,
  caller: Actor,
  { operation, about }: Verb,
  object: CompanyObject,
): { permitted: boolean; reason?: string } => {
  const part = object.parts.find(({ kind }) => kind !== 'facet') ?? object.parts[0];
  const denied = Operation.getRequirements(operation)
    .map((requirement) => check(model, caller, requirement, partTarget(object, part), about.argument))
    .find(Check.isDenied);
  return denied ? { permitted: false, reason: Check.describeReason(denied.reason) } : { permitted: true };
};
