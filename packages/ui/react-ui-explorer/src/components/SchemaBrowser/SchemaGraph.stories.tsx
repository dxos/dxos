//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Operation from '@dxos/compute/Operation';
import { DXN, Ref, Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import {
  Channel,
  Employer,
  Event,
  HasConnection,
  HasRelationship,
  HasSubject,
  Issue,
  Message,
  Milestone,
  Organization,
  Person,
  PullRequest,
  Repo,
  Task,
  TaskSet,
  Thread,
} from '@dxos/types';

import { translations } from '#translations';

import { NarrowFrame } from '../../testing/index.ts';
import { type OperationSignature } from './schema-operations.ts';
import { SchemaGraph, type SchemaGraphProps } from './SchemaBrowser.tsx';

/** A few types, of which a person is joined to two. */
const SIMPLE = [Organization.Organization, Person.Person, Task.Task, TaskSet.TaskSet];

/** Many types, with relations among them, of which a person is joined to several. */
const COMPLEX = [
  ...SIMPLE,
  Channel.Channel,
  Employer.Employer,
  Event.Event,
  HasConnection.HasConnection,
  HasRelationship.HasRelationship,
  HasSubject.HasSubject,
  Issue.Issue,
  Message.Message,
  Milestone.Milestone,
  PullRequest.PullRequest,
  Repo.Repo,
  Thread.Thread,
];

const PERSON = Type.getTypename(Person.Person);
const ORGANIZATION = Type.getTypename(Organization.Organization);
const TASK = Type.getTypename(Task.Task);
const TASK_SET = Type.getTypename(TaskSet.TaskSet);

const FindPeople = Operation.make({
  meta: { key: DXN.make('org.example.operation.findPeople'), name: 'Find people' },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization), role: Schema.optional(Schema.String) }),
  output: Schema.Struct({ people: Schema.Array(Type.getSchema(Person.Person)) }),
});

const AssignTask = Operation.make({
  meta: { key: DXN.make('org.example.operation.assignTask'), name: 'Assign task' },
  input: Schema.Struct({ task: Ref.Ref(Task.Task), assignee: Ref.Ref(Person.Person) }),
  output: Schema.Struct({ assigned: Schema.Boolean }),
});

const ListTasks = Operation.make({
  meta: { key: DXN.make('org.example.operation.listTasks'), name: 'List tasks' },
  input: Schema.Struct({ assignee: Ref.Ref(Person.Person) }),
  output: Schema.Struct({ tasks: Schema.Array(Type.getSchema(Task.Task)) }),
});

const Rename = Operation.make({
  meta: { key: DXN.make('org.example.operation.rename'), name: 'Rename' },
  input: Schema.Struct({ person: Ref.Ref(Person.Person), name: Schema.String }),
  output: Schema.Struct({ person: Type.getSchema(Person.Person) }),
});

const Enrich = Operation.make({
  meta: { key: DXN.make('org.example.operation.enrich'), name: 'Enrich' },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization) }),
  output: Schema.Struct({ organization: Type.getSchema(Organization.Organization) }),
});

const make = (name: string, input: Schema.Top, output: Schema.Top): OperationSignature => ({
  meta: { key: `org.example.operation.${name.toLowerCase().replaceAll(' ', '-')}`, name },
  input,
  output,
});

const personRef = Schema.Struct({ person: Ref.Ref(Person.Person) });

/** A few operations, which join a person to an organization and a task. */
const FEW: OperationSignature[] = [FindPeople, AssignTask, ListTasks, Rename, Enrich];

/** Many operations, which join a person to most of the other types, some by several. */
const MANY: OperationSignature[] = [
  ...FEW,
  make('Find employer', personRef, Schema.Struct({ organization: Type.getSchema(Organization.Organization) })),
  make('List messages', personRef, Schema.Struct({ messages: Schema.Array(Type.getSchema(Message.Message)) })),
  make(
    'Send message',
    Schema.Struct({ to: Ref.Ref(Person.Person), channel: Ref.Ref(Channel.Channel) }),
    Schema.Struct({ message: Type.getSchema(Message.Message) }),
  ),
  make(
    'Find author',
    Schema.Struct({ message: Ref.Ref(Message.Message) }),
    Schema.Struct({ author: Type.getSchema(Person.Person) }),
  ),
  make(
    'Schedule',
    Schema.Struct({ attendee: Ref.Ref(Person.Person) }),
    Schema.Struct({ event: Type.getSchema(Event.Event) }),
  ),
  make(
    'List attendees',
    Schema.Struct({ event: Ref.Ref(Event.Event) }),
    Schema.Struct({ people: Schema.Array(Type.getSchema(Person.Person)) }),
  ),
  make('Assign issue', Schema.Struct({ issue: Ref.Ref(Issue.Issue), assignee: Ref.Ref(Person.Person) }), Schema.Void),
  make('List reviews', personRef, Schema.Struct({ pulls: Schema.Array(Type.getSchema(PullRequest.PullRequest)) })),
  make(
    'Find maintainers',
    Schema.Struct({ repo: Ref.Ref(Repo.Repo) }),
    Schema.Struct({ people: Schema.Array(Type.getSchema(Person.Person)) }),
  ),
];

/** The graph round a type that a click on another box puts in the middle, as a host does. */
const GraphStory = ({ typename: initial, ...props }: SchemaGraphProps) => {
  const [typename, setTypename] = useState(initial);
  return <SchemaGraph {...props} typename={typename} onSelect={setTypename} />;
};

/** The graph in the whole view, or the vertical one in a pane as narrow as it is. */
const DefaultStory = (props: SchemaGraphProps) =>
  props.orientation === 'vertical' ? (
    <NarrowFrame>
      <GraphStory {...props} />
    </NarrowFrame>
  ) : (
    <GraphStory {...props} />
  );

const meta: Meta<typeof SchemaGraph> = {
  title: 'ui/react-ui-explorer/SchemaGraph',
  component: SchemaGraph,
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD = { timeout: 10_000 };

const findBox = (canvasElement: HTMLElement, typename: string) =>
  waitFor(() => {
    const box = canvasElement.querySelector<HTMLElement>(`[data-typename="${typename}"]`);
    invariant(box, `no box for ${typename}`);
    return box;
  }, LOAD);

const typenamesOf = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="schema-browser.entity"]')]
    .map((box) => box.dataset.typename)
    .toSorted();

const centerOf = (box: HTMLElement) => {
  const { left, width } = box.getBoundingClientRect();
  return left + width / 2;
};

const rectOf = (box: HTMLElement) => box.getBoundingClientRect();

const linkCount = (canvasElement: HTMLElement) => canvasElement.querySelectorAll('path[data-link-id]').length;

export const Default: Story = {
  args: { types: SIMPLE, typename: PERSON },
};

/** The semantic layer: a type between the types that refer to it, on its left, and those it refers to, on its right. */
export const Semantic: Story = {
  args: { types: SIMPLE, typename: PERSON },
  play: async ({ canvasElement }) => {
    const person = await findBox(canvasElement, PERSON);
    const organization = await findBox(canvasElement, ORGANIZATION);
    const task = await findBox(canvasElement, TASK);
    // A task set holds tasks and names no person, so it is no part of the graph round Person.
    await expect(typenamesOf(canvasElement)).not.toContain(TASK_SET);
    await expect(centerOf(task)).toBeLessThan(centerOf(person));
    await expect(centerOf(organization)).toBeGreaterThan(centerOf(person));
    await waitFor(() => expect(linkCount(canvasElement)).toBeGreaterThan(1), LOAD);

    // Another box that is clicked is the type the graph is then drawn round.
    await userEvent.click(task);
    await waitFor(() => expect(typenamesOf(canvasElement)).toContain(TASK_SET), LOAD);
  },
};

/** The semantic layer among many types: relations that have fields are boxes, with what they join the type to. */
export const SemanticComplex: Story = {
  args: { types: COMPLEX, typename: PERSON },
  play: async ({ canvasElement }) => {
    await findBox(canvasElement, PERSON);
    await waitFor(() => expect(typenamesOf(canvasElement).length).toBeGreaterThan(4), LOAD);
    await waitFor(() => expect(linkCount(canvasElement)).toBeGreaterThan(3), LOAD);
  },
};

/** The semantic layer, vertical: the headers of the boxes in one column, referrers above the type. */
export const SemanticVertical: Story = {
  args: { types: SIMPLE, typename: PERSON, orientation: 'vertical' },
  play: async ({ canvasElement }) => {
    const person = await findBox(canvasElement, PERSON);
    const organization = await findBox(canvasElement, ORGANIZATION);
    const task = await findBox(canvasElement, TASK);
    await expect(Math.round(centerOf(task))).toBe(Math.round(centerOf(person)));
    await expect(rectOf(task).bottom).toBeLessThanOrEqual(rectOf(person).top);
    await expect(rectOf(organization).top).toBeGreaterThanOrEqual(rectOf(person).bottom);
    // A box of the vertical graph is its header alone.
    await expect(within(person).queryByTestId('schema-fields.field')).toBeNull();
  },
};

export const SemanticComplexVertical: Story = {
  args: { types: COMPLEX, typename: PERSON, orientation: 'vertical' },
  play: async ({ canvasElement }) => {
    const person = await findBox(canvasElement, PERSON);
    const boxes = [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="schema-browser.entity"]')];
    await expect(boxes.length).toBeGreaterThan(4);
    await expect(new Set(boxes.map((box) => Math.round(centerOf(box)))).size).toBe(1);
    await expect(rectOf(person).width).toBeGreaterThan(0);
  },
};

/** The kinetic layer: a type and the types its operations also take or give, each line an operation. */
export const Kinetic: Story = {
  args: { types: SIMPLE, typename: PERSON, layer: 'kinetic', operations: FEW },
  play: async ({ canvasElement }) => {
    const person = await findBox(canvasElement, PERSON);
    // Find people gives a person from an organization; List tasks gives tasks from a person, and Assign task takes both.
    await expect(typenamesOf(canvasElement)).toEqual([ORGANIZATION, PERSON, TASK].toSorted());
    await expect(centerOf(await findBox(canvasElement, ORGANIZATION))).toBeLessThan(centerOf(person));
    await expect(centerOf(await findBox(canvasElement, TASK))).toBeGreaterThan(centerOf(person));
    // The boxes list the fields of their types, as in the semantic layer; the operations are the lines alone.
    const rows = within(person).getAllByTestId('schema-fields.field');
    await expect(rows[0]).toHaveTextContent('fullName');
    // An organization and a task are each joined to the person by a line.
    await waitFor(() => expect(linkCount(canvasElement)).toBeGreaterThan(1), LOAD);
  },
};

/** The kinetic layer with many operations: several join the type to one other, each way. */
export const KineticComplex: Story = {
  args: { types: COMPLEX, typename: PERSON, layer: 'kinetic', operations: MANY },
  play: async ({ canvasElement }) => {
    await findBox(canvasElement, PERSON);
    await waitFor(() => expect(typenamesOf(canvasElement).length).toBeGreaterThan(6), LOAD);
    await waitFor(() => expect(linkCount(canvasElement)).toBeGreaterThan(6), LOAD);
  },
};

export const KineticVertical: Story = {
  args: { types: SIMPLE, typename: PERSON, layer: 'kinetic', operations: FEW, orientation: 'vertical' },
  play: async ({ canvasElement }) => {
    const person = await findBox(canvasElement, PERSON);
    const organization = await findBox(canvasElement, ORGANIZATION);
    const task = await findBox(canvasElement, TASK);
    await expect(rectOf(organization).bottom).toBeLessThanOrEqual(rectOf(person).top);
    await expect(rectOf(task).top).toBeGreaterThanOrEqual(rectOf(person).bottom);
  },
};

export const KineticComplexVertical: Story = {
  args: { types: COMPLEX, typename: PERSON, layer: 'kinetic', operations: MANY, orientation: 'vertical' },
  play: async ({ canvasElement }) => {
    await findBox(canvasElement, PERSON);
    const boxes = [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="schema-browser.entity"]')];
    await expect(boxes.length).toBeGreaterThan(6);
    await expect(new Set(boxes.map((box) => Math.round(centerOf(box)))).size).toBe(1);
  },
};
