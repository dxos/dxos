//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { useCallback, useContext, useEffect, useState } from 'react';

import { Tree, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { GROUPS, useChoice } from './choices.ts';

type Node = { id: string; label: string; children?: Node[] };

const TREE_ID = 'containers';

const ROOT: Node = {
  id: 'root',
  label: 'Containers',
  children: GROUPS.map(({ label, items }) => ({
    id: `group-${label}`,
    label,
    children: items.map(({ value, label }) => ({ id: value, label })),
  })),
};

/** Built once, so a branch the reader closed stays closed as they pick. */
const createModel = () =>
  createStaticTreeModel<Node>(ROOT, {
    getChildren: ({ children }) => children,
    getProps: ({ label }) => ({ label }),
    isOpen: () => true,
  });

/** A branch names a kind, which has nothing to show. */
const canSelect = ({ item }: { item: Node }) => !item.children;

type ContainerTreeProps = { value: string; onValueChange: (value: string) => void };

/** Every container, under a branch for each kind. */
const ContainerTree = ({ value, onValueChange }: ContainerTreeProps) => {
  const registry = useContext(RegistryContext);
  const [model] = useState(createModel);
  useEffect(() => {
    for (const group of ROOT.children ?? []) {
      for (const { id } of group.children ?? []) {
        const atom = model.stateAtom([TREE_ID, group.id, id]);
        registry.set(atom, { ...registry.get(atom), current: id === value });
      }
    }
  }, [model, registry, value]);
  const handleOpenChange = useCallback(
    ({ path, open }: { path: string[]; open: boolean }) => {
      const atom = model.stateAtom(path);
      registry.set(atom, { ...registry.get(atom), open });
    },
    [model, registry],
  );
  const handleSelect = useCallback(({ item }: TreeSelectEvent<Node>) => onValueChange(item.id), [onValueChange]);
  return (
    <Tree.Root
      model={model}
      rootId={model.rootId}
      id={TREE_ID}
      indentGuides
      canSelect={canSelect}
      onOpenChange={handleOpenChange}
      onSelect={handleSelect}
    >
      <Tree.Label srOnly>Containers</Tree.Label>
      <Tree.Content />
    </Tree.Root>
  );
};

export type ShowcaseBrowserProps = { defaultValue?: string };

/** A tree of the containers by kind, and the picked one beside it over the same companies and the same selection. */
export const ShowcaseBrowser = ({ defaultValue = 'fact-list' }: ShowcaseBrowserProps) => {
  const { value, setValue, label, View } = useChoice(defaultValue);
  return (
    <div className='dx-fill grid grid-cols-[18rem_minmax(0,1fr)] gap-1 bg-deck-surface'>
      <Panel.Root classNames='min-w-0 bg-base-surface' data-testid='browser-tree'>
        <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>
          <ContainerTree value={value} onValueChange={setValue} />
        </Panel.Body>
      </Panel.Root>
      <Panel.Root classNames='min-w-0 bg-base-surface' data-testid='browser-container'>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.Text>{label}</Toolbar.Text>
          </Toolbar.Root>
        </Panel.Header>
        {/* One bounded cell: some containers take their height from the parent, and would otherwise grow past the panel. */}
        <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>{View && <View key={value} />}</Panel.Body>
      </Panel.Root>
    </div>
  );
};
