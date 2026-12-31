//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import {
  type MemoryGraph,
  type MemoryReference,
  type MemoryRelation,
  ObjectNavigator,
  type ObjectNavigatorNode,
  createMemorySource,
} from '@dxos/react-ui-explorer';
import * as Layout from '@dxos/react-ui/Layout';

import { DOCUMENTS, PROJECTS, SUPPLIES } from '../content/relationships.ts';
import { COMPANY_ICON } from './linear.tsx';
import { type Company, useShowcase } from './ShowcaseProvider.tsx';

/** The companies and their people, joined by the projects, tasks, documents and supplies between them. */
const createGraph = (companies: Company[]): MemoryGraph => {
  const nodes: ObjectNavigatorNode[] = [];
  const references: MemoryReference[] = [];
  const relations: MemoryRelation[] = [];

  // Records name what they point at, and a story can rename a company, so a name that is gone is left out.
  const ids = new Map<string, string>();
  const resolve = (names: readonly string[]) => names.flatMap((name) => ids.get(name) ?? []);
  const add = (name: string, node: Omit<ObjectNavigatorNode, 'label'>) => {
    ids.set(name, node.id);
    nodes.push({ label: name, ...node });
  };
  const refer = (source: string, property: string, name: string) => {
    const targets = resolve([name]);
    if (targets.length > 0) {
      references.push({ source, property, targets });
    }
  };
  const relate = (typename: string, source: string, names: readonly string[]) =>
    relations.push(...resolve(names).map((target) => ({ typename, source, target })));

  for (const { id, name, description, statusTitle, value, people } of companies) {
    add(name, {
      id,
      typename: 'Organization',
      icon: COMPANY_ICON,
      hue: 'amber',
      description,
      properties: [
        { label: 'Stage', value: statusTitle },
        { label: 'Value', value: String(value) },
      ],
    });
    for (const person of people) {
      add(person.name, { id: person.id, typename: 'Person', icon: 'ph--user--regular', hue: 'sky' });
      references.push({ source: person.id, property: 'organization', targets: [id] });
    }
  }

  for (const { title, status, description, tasks } of PROJECTS) {
    add(title, {
      id: `project:${title}`,
      typename: 'Project',
      icon: 'ph--kanban--regular',
      hue: 'violet',
      description,
      properties: [{ label: 'Status', value: status }],
    });
    for (const task of tasks) {
      add(task.title, {
        id: `task:${task.title}`,
        typename: 'Task',
        icon: 'ph--check-square--regular',
        hue: 'emerald',
        properties: [{ label: 'Status', value: task.status }],
      });
    }
  }
  for (const { title, description } of DOCUMENTS) {
    add(title, {
      id: `document:${title}`,
      typename: 'Document',
      icon: 'ph--file-text--regular',
      hue: 'rose',
      description,
    });
  }

  // Links come after every node, as they can point forward: a task waits for one in a later project.
  for (const { title, owner, partners, tasks } of PROJECTS) {
    const id = `project:${title}`;
    refer(id, 'owner', owner);
    references.push({ source: id, property: 'partners', array: true, targets: resolve(partners) });
    for (const task of tasks) {
      const taskId = `task:${task.title}`;
      refer(taskId, 'project', title);
      refer(taskId, 'assignee', task.assignee);
      relate('DependsOn', taskId, task.dependsOn ? [task.dependsOn] : []);
    }
  }
  for (const { title, author, mentions } of DOCUMENTS) {
    const id = `document:${title}`;
    refer(id, 'author', author);
    relate('Mentions', id, mentions);
  }
  for (const [supplier, customers] of SUPPLIES) {
    for (const id of resolve([supplier])) {
      relate('Supplies', id, customers);
    }
  }

  return {
    nodes,
    references,
    relations,
    ports: {
      Organization: ['rel:Supplies'],
      Person: ['ref:organization'],
      Project: ['ref:owner', 'ref:partners'],
      Task: ['ref:project', 'ref:assignee', 'rel:DependsOn'],
      Document: ['ref:author', 'rel:Mentions'],
    },
  };
};

/** `ObjectNavigator`: one company between the objects that point at it and those it points at. */
export const ObjectNavigatorView = () => {
  const { companies, selected } = useShowcase();
  const source = useMemo(() => createMemorySource(createGraph(companies)), [companies]);
  const focus = selected ?? companies[0].id;
  return (
    // Keyed: the focus is read once, on mount.
    <ObjectNavigator.Root key={focus} source={source} defaultFocus={[focus]} mode='expand' cardMode='full'>
      <Layout.Container>
        <ObjectNavigator.Viewport />
      </Layout.Container>
    </ObjectNavigator.Root>
  );
};
