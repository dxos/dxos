//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as DelegationSkill from '@dxos/assistant-toolkit/DelegationSkill';
import { Obj, Ref, Type } from '@dxos/echo';
import * as CrmOperation from '@dxos/plugin-crm/CrmOperation';
import { Message, Organization, Person, PullRequest, Task } from '@dxos/types';

import { WriteObject } from '../access.ts';
import { type Verb, existing, makeMessage, own } from '../verbs.ts';
import { TODAY } from './credentials.ts';
import { Deal } from './types.ts';

const person = Ref.Ref(Person.Person);

/** Three of the repo's own definitions, and the story's. */
export const VERBS: readonly Verb[] = [
  existing(CrmOperation.ResearchPerson, 'subject', Person.Person),
  existing(CrmOperation.ResearchOrganization, 'subject', Organization.Organization),
  existing(DelegationSkill.Operations.SessionDelegate, 'task', Task.Task),
  own({
    key: 'io.alienlabs.operation.graph.summarizeOpenWork',
    title: 'Summarize open work',
    description: 'Says what a person has in hand, from the tasks and pull requests that name them.',
    icon: 'ph--text-align-left--regular',
    about: { argument: 'person', of: Person.Person },
    input: Schema.Struct({ person }),
    output: Schema.String,
    give: (object) => `Open work of ${Obj.getLabel(object) ?? 'this person'}`,
  }),
  own({
    key: 'io.alienlabs.operation.graph.scheduleOneToOne',
    title: 'Schedule a one-to-one',
    description: 'Finds a time that suits the caller and a person.',
    icon: 'ph--calendar-plus--regular',
    about: { argument: 'person', of: Person.Person },
    input: Schema.Struct({ person, minutes: Schema.optional(Schema.Number) }),
    output: Schema.Struct({ at: Schema.String }),
    give: () => ({ at: new Date(TODAY).toISOString() }),
  }),
  own({
    key: 'io.alienlabs.operation.graph.assignTask',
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
    key: 'io.alienlabs.operation.graph.splitTask',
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
    key: 'io.alienlabs.operation.graph.draftRenewal',
    title: 'Draft renewal',
    description: 'Writes a first draft of the offer that renews a deal.',
    icon: 'ph--file-text--regular',
    about: { argument: 'deal', of: Deal },
    input: Schema.Struct({ deal: Ref.Ref(Deal), months: Schema.optional(Schema.Number) }),
    output: Schema.String,
    give: (object) => `Renewal of ${Obj.getLabel(object) ?? 'this deal'}`,
  }),
  own({
    key: 'io.alienlabs.operation.graph.requestReview',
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
    key: 'io.alienlabs.operation.graph.makeTask',
    title: 'Make a task',
    description: 'Turns what a message asks for into a task.',
    icon: 'ph--check-square--regular',
    about: { argument: 'message', of: Message.Message },
    input: Schema.Struct({ message: Ref.Ref(Message.Message) }),
    output: Type.getSchema(Task.Task),
    give: (object) => Task.make({ title: Obj.getLabel(object) ?? 'Follow up on a message' }),
  }),
  own({
    key: 'io.alienlabs.operation.graph.draftReply',
    title: 'Draft a reply',
    description: 'Writes an answer to a message for the caller to send.',
    icon: 'ph--arrow-bend-up-left--regular',
    about: { argument: 'message', of: Message.Message },
    input: Schema.Struct({ message: Ref.Ref(Message.Message), text: Schema.optional(Schema.String) }),
    output: Type.getSchema(Message.Message),
    give: (_, input, { name }) => makeMessage(name, input, TODAY),
  }),
];
