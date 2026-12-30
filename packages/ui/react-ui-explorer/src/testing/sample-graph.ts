//
// Copyright 2026 DXOS.org
//

import { random } from '@dxos/random';
import { type Hue } from '@dxos/ui-types';

import {
  type MemoryGraph,
  type MemoryReference,
  type MemoryRelation,
  type ObjectNavigatorNode,
} from '../model/index.ts';

export type SampleGraphOptions = {
  seed?: number;
};

const STATUS = ['Backlog', 'Active', 'Review', 'Done'];

const titleCase = (text: string) => text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

/**
 * A small workspace: organizations, people, projects, tasks and documents joined by single references
 * (`employer`, `owner`, `project`, `assignee`, `reviewer`, `author`), an array reference (`Project.members`) and two relation
 * types (`Mentions`, `DependsOn`). The first person is a hub with many incoming edges; the first task's assignee also reviews it.
 */
export const createSampleGraph = ({ seed = 1 }: SampleGraphOptions = {}): MemoryGraph => {
  random.seed(seed);
  const make = (
    typename: string,
    icon: string,
    hue: Hue,
    count: number,
    build: (index: number) => Omit<ObjectNavigatorNode, 'id' | 'typename' | 'icon' | 'hue'>,
  ) =>
    Array.from({ length: count }, (_, index) => ({ id: `${typename}-${index}`, typename, icon, hue, ...build(index) }));

  const organizations = make('Organization', 'ph--buildings--regular', 'amber', 5, () => ({
    label: random.company.name(),
    description: random.lorem.sentence(),
  }));
  const people = make('Person', 'ph--user--regular', 'sky', 16, () => ({
    label: random.person.fullName(),
    properties: [
      { label: 'Title', value: random.person.jobTitle() },
      { label: 'Email', value: random.internet.email() },
    ],
  }));
  const projects = make('Project', 'ph--kanban--regular', 'violet', 7, () => ({
    label: random.commerce.productName(),
    description: random.lorem.sentence(),
    properties: [{ label: 'Status', value: random.helpers.arrayElement(STATUS) }],
  }));
  const tasks = make('Task', 'ph--check-square--regular', 'emerald', 20, () => ({
    label: random.todo.title(),
    properties: [{ label: 'Status', value: random.helpers.arrayElement(STATUS) }],
  }));
  const documents = make('Document', 'ph--file-text--regular', 'rose', 12, () => ({
    label: titleCase(random.lorem.words({ min: 2, max: 4 })),
    description: random.lorem.paragraph(),
  }));

  const [hub] = people;
  const ids = (nodes: ObjectNavigatorNode[]) => nodes.map((node) => node.id);
  const references: MemoryReference[] = [];
  const relations: MemoryRelation[] = [];
  const ref = (source: ObjectNavigatorNode, property: string, target: ObjectNavigatorNode) =>
    references.push({ source: source.id, property, targets: [target.id] });

  for (const person of people) {
    ref(person, 'employer', person === hub ? organizations[0] : random.helpers.arrayElement(organizations));
  }
  for (const project of projects) {
    ref(project, 'owner', random.helpers.arrayElement(organizations));
    const members = random.helpers.randomSubset(ids(people.slice(1)), { min: 2, max: 5 });
    references.push({
      source: project.id,
      property: 'members',
      array: true,
      targets: random.datatype.boolean({ probability: 0.6 }) ? [hub.id, ...members] : members,
    });
  }
  for (const task of tasks) {
    ref(task, 'project', random.helpers.arrayElement(projects));
    ref(task, 'assignee', random.datatype.boolean({ probability: 0.4 }) ? hub : random.helpers.arrayElement(people));
  }
  for (const document of documents) {
    ref(document, 'author', random.helpers.arrayElement(people));
    const mentioned = random.helpers.randomSubset(ids([...people, ...projects, ...tasks]), { min: 1, max: 4 });
    if (random.datatype.boolean({ probability: 0.6 }) && !mentioned.includes(hub.id)) {
      mentioned.push(hub.id);
    }
    for (const target of mentioned) {
      relations.push({ typename: 'Mentions', source: document.id, target });
    }
  }
  for (let index = 0; index < 10; index++) {
    const [source, target] = random.helpers.randomSubset(ids(tasks), 2);
    relations.push({ typename: 'DependsOn', source, target });
  }
  // The first task is reviewed by its own assignee, so two of its fields point at one person and their links merge.
  const assignees = new Map(
    references.filter((entry) => entry.property === 'assignee').map((entry) => [entry.source, entry.targets[0]]),
  );
  for (const task of tasks) {
    const reviewer = task === tasks[0] ? assignees.get(task.id) : random.helpers.arrayElement(people).id;
    if (reviewer) {
      references.push({ source: task.id, property: 'reviewer', targets: [reviewer] });
    }
  }

  return {
    nodes: [...organizations, ...people, ...projects, ...tasks, ...documents],
    references,
    relations,
    ports: {
      Person: ['ref:employer'],
      Project: ['ref:owner', 'ref:members'],
      Task: ['ref:project', 'ref:assignee', 'ref:reviewer', 'rel:DependsOn'],
      Document: ['ref:author', 'rel:Mentions'],
    },
  };
};
