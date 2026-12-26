//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { useCallback, useContext, useMemo, useRef } from 'react';

import type * as Process from '@dxos/compute/Process';
import { Tree, type TreeNode, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import * as Hooks from '@dxos/react-ui/Hooks';
import { Flex } from '@dxos/react-ui/Layout';
import { type Label } from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';

import { translationKey } from '../../translations.ts';
import { StatusIcon } from '../ProcessTree/StatusIcon.tsx';

/**
 * How a session holds an object: it accompanies it (`companion`), has it on its checklist (`task`), or has it bound
 * into its working set (`context`).
 */
export type SessionRelation = 'companion' | 'task' | 'context';

type SessionItem = {
  id: string;
  /** Reported through `onOpen` when the row is picked. */
  uri: string;
  label: Label;
  icon?: string;
  iconHue?: string;
};

export type SessionObject = SessionItem & {
  /** Every way the session holds it, so an object is one row. */
  relations: readonly SessionRelation[];
};

export type SessionEntry = SessionItem & {
  /** State of the session's process; absent when it has none. */
  state?: Process.State;
  objects: readonly SessionObject[];
};

export type SessionListProps = {
  sessions: readonly SessionEntry[];
  onOpen?: (uri: string) => void;
};

/** Agent sessions, each with the objects it is associated with beneath it. */
export const SessionList = Util.composable<HTMLDivElement, SessionListProps>(
  ({ sessions, onOpen, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const registry = useContext(RegistryContext);
    // Outside the model, which is rebuilt whenever a session changes: a collapse must survive that.
    const openRef = useRef(new Map<string, boolean>());
    const model = useMemo(
      () =>
        createStaticTreeModel<SessionNode>(
          { id: ROOT_ID, children: sessions.map(toSessionNode) },
          {
            getChildren: (node) => node.children,
            getProps: ({ id, item }) => ({ label: item?.label ?? id, icon: item?.icon, iconHue: item?.iconHue }),
            isOpen: (_, path) => openRef.current.get(path.join('/')) ?? true,
          },
        ),
      [sessions],
    );

    const handleOpenChange = useCallback(
      ({ path, open }: { path: string[]; open: boolean }) => {
        openRef.current.set(path.join('/'), open);
        const atom = model.stateAtom(path);
        registry.set(atom, { ...registry.get(atom), open });
      },
      [model, registry],
    );

    const handleSelect = useCallback(
      ({ item }: TreeSelectEvent<SessionNode>) => {
        if (item.item) {
          onOpen?.(item.item.uri);
        }
      },
      [onOpen],
    );

    if (sessions.length === 0) {
      return (
        <Flex {...Util.composableProps(props, { classNames: 'p-2 text-sm text-fg-subtle' })} ref={forwardedRef}>
          {t('sessions-empty.message')}
        </Flex>
      );
    }

    return (
      <div {...Util.composableProps(props, { classNames: 'flex flex-col min-h-0' })} ref={forwardedRef}>
        <Tree.Root
          id={ROOT_ID}
          model={model}
          virtual='fixed'
          size='md'
          columns={COLUMNS}
          onOpenChange={handleOpenChange}
          onSelect={handleSelect}
        >
          <Tree.Content>{renderRow}</Tree.Content>
        </Tree.Root>
      </div>
    );
  },
);

SessionList.displayName = 'SessionList';

type SessionNode = {
  id: string;
  /** Absent on the synthetic root, which is never rendered. */
  item?: SessionItem;
  state?: Process.State;
  relations?: readonly SessionRelation[];
  children: SessionNode[];
};

const ROOT_ID = 'sessions';

/** Disclosure, icon, label, then how the session holds the object, or the state of the session's process. */
const COLUMNS = 'var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content';

const toSessionNode = ({ objects, state, ...item }: SessionEntry): SessionNode => ({
  id: item.id,
  item,
  state,
  children: objects.map(({ relations, ...object }) => ({
    // The model finds a row by its id alone, and an object can be in several sessions.
    id: `${item.id}:${object.id}`,
    item: object,
    relations,
    children: [],
  })),
});

const renderRow = (node: TreeNode<SessionNode>) => <SessionRow node={node} />;

const SessionRow = ({ node }: { node: TreeNode<SessionNode> }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { state, relations } = node.item ?? {};
  return (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      <Tree.ItemIcon />
      <Tree.ItemText />
      <span className='flex items-center px-2 text-xs text-fg-muted whitespace-nowrap'>
        {state && <StatusIcon state={state} />}
        {relations?.map((relation) => t(`session-${relation}.label`)).join(', ')}
      </span>
    </Tree.Item>
  );
};
