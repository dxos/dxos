//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, { useContext, useEffect, useMemo, useRef } from 'react';

import { Tree, type TreeModel, type TreeNode, type TreeRootHandle, createStaticTreeModel } from '@dxos/react-ui-list';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type FlowState, type ResultNode } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { FlowStateLabel, NodeIcon, NodeName, isUntested } from '../NodeLabel/index.ts';
import { ancestorsOf, isSmall } from '../ResultsTable/index.ts';
import { StatusMark } from '../StatusMark/index.ts';

const TREE_ID = 'qa-results';

/** Whether the tree nests tests by where their code is, or by the flow of a spec they check. */
export type Structure = 'code' | 'flows';

const TreeRow = ({ row, flowState }: { row: TreeNode<ResultNode>; flowState?: FlowState }) => {
  const node = row.item;
  if (!node) {
    return null;
  }
  const latest = node.cells.findLast((cell) => cell !== null)?.status;
  return (
    <Tree.Item node={row}>
      <Tree.ItemIndicator />
      <Tree.ItemIcon>
        <NodeIcon node={node} />
      </Tree.ItemIcon>
      <Tree.ItemText>
        <span
          className={mx((node.type === 'stage' || isUntested(flowState)) && 'text-fg-muted')}
          title={node.packageName ?? node.flow?.title}
        >
          <NodeName node={node} />
        </span>
      </Tree.ItemText>
      <span className='flex items-center justify-end pe-2'>
        {latest === 'failed' || latest === 'flaky' ? (
          <StatusMark status={latest} size='xs' />
        ) : (
          <FlowStateLabel state={flowState} />
        )}
      </span>
    </Tree.Item>
  );
};

export type TestTreeProps = {
  structure: Structure;
  tree: readonly ResultNode[];
  flowStates?: ReadonlyMap<string, FlowState>;
  /** Holds the id of the node chosen. */
  chosen: Atom.Atom<string | undefined>;
  chosenId?: string;
  onChoose: (id: string) => void;
};

/** Every group, flow, test and stage, to choose what is shown beside it. */
export const TestTree = ({ structure, tree, flowStates, chosen, chosenId, onChoose }: TestTreeProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const registry = useContext(RegistryContext);
  const treeRef = useRef<TreeRootHandle>(null);
  // Outlives the model, which is made anew whenever the results are read again.
  const openRef = useRef(new Map<string, boolean>());

  const { model, setOpen } = useMemo(() => {
    const small = isSmall(tree);
    const root: ResultNode = { id: TREE_ID, type: 'group', name: '', cells: [], children: [...tree] };
    const base = createStaticTreeModel<ResultNode>(root, {
      getChildren: ({ children }) => children,
      getProps: ({ name }) => ({ label: name, count: undefined }),
      isOpen: ({ id, type }) => openRef.current.get(id) ?? (small && type === 'group'),
    });
    const isChosen = Atom.family((id: string | undefined) => Atom.make((get) => get(chosen) === id));
    const model: TreeModel<ResultNode> = { ...base, itemCurrent: (path) => isChosen(path.at(-1)) };
    const setOpen = ({ item, path, open }: { item: ResultNode; path: string[]; open: boolean }) => {
      openRef.current.set(item.id, open);
      const atom = base.stateAtom(path);
      registry.set(atom, { ...registry.get(atom), open });
    };
    return { model, setOpen };
  }, [tree, chosen, registry]);

  // A node can be chosen from outside the tree, where its groups may be closed.
  useEffect(() => {
    const ancestors = chosenId === undefined ? undefined : ancestorsOf(tree, chosenId);
    if (chosenId !== undefined && ancestors) {
      treeRef.current?.reveal([TREE_ID, ...ancestors, chosenId], { focus: false });
    }
  }, [tree, chosenId]);

  return (
    <Tree.Root
      ref={treeRef}
      model={model}
      rootId={TREE_ID}
      id={TREE_ID}
      size='sm'
      virtual='fixed'
      onOpenChange={setOpen}
      onSelect={({ item }) => onChoose(item.id)}
      columns='var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content'
    >
      <Tree.Label srOnly>{t(`results.tree-${structure}.label`)}</Tree.Label>
      <Tree.Content>
        {(row: TreeNode<ResultNode>) => (
          <TreeRow row={row} flowState={row.item?.flow && flowStates?.get(row.item.flow.id)} />
        )}
      </Tree.Content>
      <Tree.Empty icon='ph--funnel--regular'>{t('results.none.message')}</Tree.Empty>
    </Tree.Root>
  );
};

TestTree.displayName = 'TestTree';
