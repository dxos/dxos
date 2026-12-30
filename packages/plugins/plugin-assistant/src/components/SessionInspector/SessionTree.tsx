//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import { Tree, type TreeNode, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Tooltip from '@dxos/react-ui/Tooltip';

import { AssistantNamespace } from '../../namespace.ts';
import {
  type InspectorNode,
  type InspectorSelection,
  type ThreadRow,
  type ThreadRowStatus,
  selectionNodeId,
} from './session-inspector.ts';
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

/** Disclosure, icon, label, then the status of a thread that is active or failed. */
const COLUMNS = 'var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content';

const KIND_ICONS: Record<InspectorNode['kind'], string> = {
  root: 'ph--tree-structure--regular',
  group: 'ph--folder--regular',
  agent: 'ph--drone--regular',
  session: 'ph--sparkle--regular',
  thread: 'ph--git-branch--regular',
};

const THREAD_ICONS: Record<ThreadRow['kind'], string> = {
  main: 'ph--git-commit--regular',
  light: 'ph--lightning--regular',
  fork: 'ph--git-fork--regular',
  fresh: 'ph--robot--regular',
};

/** Idle and done are how threads normally rest, so a tag on them would hide the ones that need a look. */
const TAGGED_STATUSES: readonly ThreadRowStatus[] = ['running', 'waiting', 'failed'];

const renderRow = (node: TreeNode<InspectorNode>) => <SessionTreeRow node={node} />;

const SessionTreeRow = ({ node }: { node: TreeNode<InspectorNode> }) => {
  const item = node.item;
  const thread = item?.thread;
  return (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      {thread ? <ThreadIcon kind={thread.kind} /> : <Tree.ItemIcon icon={KIND_ICONS[item?.kind ?? 'group']} />}
      <Tree.ItemText />
      {thread && TAGGED_STATUSES.includes(thread.status) ? (
        <ThreadStatusTag status={thread.status} />
      ) : (
        <span role='none' />
      )}
    </Tree.Item>
  );
};

/** A thread's kind as an icon, named in a tooltip. */
const ThreadIcon = ({ kind }: Pick<ThreadRow, 'kind'>) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const label = t(`inspector.kind.${kind}.label`);
  return (
    <Tree.ItemIcon>
      <Tooltip.Trigger asChild content={label}>
        <span role='none'>
          <Icon.Icon icon={THREAD_ICONS[kind]} label={label} />
        </span>
      </Tooltip.Trigger>
    </Tree.ItemIcon>
  );
};
