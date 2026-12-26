//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { useCallback, useContext, useMemo } from 'react';

import { Ref } from '@dxos/echo';
import { Tree, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import { TaskList } from '@dxos/react-ui-task';
import { Task } from '@dxos/types';

import { COMPANY_ICON } from './linear.tsx';
import { type CompanyStatus, useShowcase } from './ShowcaseProvider.tsx';

type Node = { id: string; name: string; icon?: string; children?: Node[] };

/** `Tree`: companies, with the people who work there as their children. */
export const TreeView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const registry = useContext(RegistryContext);
  const model = useMemo(
    () =>
      createStaticTreeModel<Node>(
        {
          id: 'root',
          name: 'Companies',
          children: companies.map(({ id, name, people }) => ({
            id,
            name,
            icon: COMPANY_ICON,
            children: people.map((person) => ({ ...person, icon: 'ph--user--regular' })),
          })),
        },
        {
          getChildren: ({ children }) => children,
          getProps: ({ name, icon }) => ({ label: name, icon }),
          isOpen: () => true,
          isCurrent: ({ id }) => id === selected,
        },
      ),
    [companies, selected],
  );
  const handleOpenChange = useCallback(
    ({ path, open }: { path: string[]; open: boolean }) => {
      const atom = model.stateAtom(path);
      registry.set(atom, { ...registry.get(atom), open });
    },
    [model, registry],
  );
  const handleSelect = useCallback(
    ({ item, current }: TreeSelectEvent<Node>) => onSelect(current ? item.id : undefined),
    [onSelect],
  );
  return (
    <Tree.Root
      model={model}
      rootId={model.rootId}
      id='companies'
      indentGuides
      onOpenChange={handleOpenChange}
      onSelect={handleSelect}
    >
      <Tree.Label srOnly>Companies</Tree.Label>
      <Tree.Content />
    </Tree.Root>
  );
};

const TASK_STATUS: Record<CompanyStatus, Task.Status> = {
  prospect: 'todo',
  qualified: 'started',
  active: 'started',
  commit: 'done',
  reject: 'cancelled',
};

/** `TaskList`: each company as a task, with a subtask for each person to call. */
export const TaskListView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const { tasks, companyOf } = useMemo(() => {
    const companyOf = new Map<string, string>();
    const tasks = companies.flatMap(({ id, name, description, status, people }) => {
      const calls = people.map((person) => Task.make({ title: `Call ${person.name}`, status: 'todo' }));
      const subtasks = calls.map((call) => Ref.make(call));
      const task = Task.make({ title: name, description, status: TASK_STATUS[status], subtasks });
      [task, ...calls].forEach((item) => companyOf.set(item.id, id));
      return [task, ...calls];
    });
    return { tasks, companyOf };
  }, [companies]);
  // An empty id rather than none, which would leave the list to track its own selection.
  const current = tasks.find(({ id }) => selected !== undefined && companyOf.get(id) === selected)?.id ?? '';
  return (
    <TaskList.Root
      tasks={tasks}
      hierarchical
      showDescription
      selected={current}
      onTaskSelect={(task) => onSelect(task && companyOf.get(task.id))}
    >
      <TaskList.Viewport>
        <TaskList.Content />
      </TaskList.Viewport>
    </TaskList.Root>
  );
};
