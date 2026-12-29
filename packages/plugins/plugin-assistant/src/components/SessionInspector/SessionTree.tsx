//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import { Tree, type TreeNode, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { AssistantNamespace } from '../../namespace.ts';
import { type InspectorNode, type InspectorSelection, selectionNodeId } from './session-inspector.ts';
import { ThreadStatusTag } from './ThreadStatusTag.tsx';

/** Props of {@link SessionTree}. */
export type SessionTreeProps = {
  /** The tree, whose root is not drawn. */
  root: InspectorNode;
  /** The selected row. */
  selection?: InspectorSelection;
  /** Whether a row shows its children. */
  isOpen: (node: InspectorNode) => boolean;
  /** Called when a row is opened or closed. */
  onOpenChange: (node: InspectorNode, open: boolean) => void;
  /** Called when a row that shows something is selected. */
  onSelect: (selection: InspectorSelection) => void;
};

/** Agents, their sessions and the threads of each session read so far; a session not read yet can still be opened. */
export const SessionTree = ({ root, selection, isOpen, onOpenChange, onSelect }: SessionTreeProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const selectedId = selection && selectionNodeId(selection);
  const model = useMemo(
    () =>
      createStaticTreeModel<InspectorNode>(root, {
        getChildren: (node) => (node.children ? [...node.children] : undefined),
        getProps: (node) => ({
          label: node.label,
          testId: `assistant.inspector.row.${node.kind}`,
          // A session that has not been read has no children yet; a placeholder keeps its chevron live.
          ...(node.children ? {} : { parentOf: [`${node.id}:pending`] }),
        }),
        isOpen,
        isCurrent: (node) => node.id === selectedId,
      }),
    [root, isOpen, selectedId],
  );

  const handleOpenChange = useCallback(
    ({ item, open }: { item: InspectorNode; open: boolean }) => onOpenChange(item, open),
    [onOpenChange],
  );

  const handleSelect = useCallback(
    ({ item }: TreeSelectEvent<InspectorNode>) => {
      if (item.selection) {
        onSelect(item.selection);
      } else {
        onOpenChange(item, !isOpen(item));
      }
    },
    [isOpen, onOpenChange, onSelect],
  );

  return (
    <Tree.Root
      id={root.id}
      model={model}
      size='sm'
      columns={COLUMNS}
      onOpenChange={handleOpenChange}
      onSelect={handleSelect}
    >
      <Tree.Label srOnly>{t('inspector.tree.label')}</Tree.Label>
      <Tree.Content>{renderRow}</Tree.Content>
    </Tree.Root>
  );
};

SessionTree.displayName = 'SessionTree';

/** Disclosure, icon, label, then a thread's status. */
const COLUMNS = 'var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content';

const KIND_ICONS: Record<InspectorNode['kind'], string> = {
  root: 'ph--tree-structure--regular',
  group: 'ph--folder--regular',
  agent: 'ph--drone--regular',
  session: 'ph--sparkle--regular',
  thread: 'ph--git-branch--regular',
};

const THREAD_ICONS: Record<NonNullable<InspectorNode['thread']>['kind'], string> = {
  main: 'ph--git-commit--regular',
  light: 'ph--lightning--regular',
  fork: 'ph--git-fork--regular',
  fresh: 'ph--robot--regular',
};

const renderRow = (node: TreeNode<InspectorNode>) => <SessionTreeRow node={node} />;

const SessionTreeRow = ({ node }: { node: TreeNode<InspectorNode> }) => {
  const item = node.item;
  return (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      <Tree.ItemIcon icon={item?.thread ? THREAD_ICONS[item.thread.kind] : KIND_ICONS[item?.kind ?? 'group']} />
      <Tree.ItemText />
      {item?.thread ? <ThreadStatusTag kind={item.thread.kind} status={item.thread.status} /> : <span role='none' />}
    </Tree.Item>
  );
};
