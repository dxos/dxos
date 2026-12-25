//
// Copyright 2025 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import type * as Atom from 'effect/reactivity/Atom';
import React, { type ComponentPropsWithoutRef, type PropsWithChildren, useCallback, useContext, useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Board, useBoard } from '@dxos/react-ui-mosaic';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Util from '@dxos/react-ui/Util';
import type { ProjectionModel } from '@dxos/schema';

import { useKanbanBoardModel, useKanbanColumnEventHandler } from '#hooks';
import { Kanban, KanbanConstants } from '#types';

import { KanbanNamespace } from '../../namespace.ts';
import { getOrderFromArrangement } from '../../util/index.ts';
import {
  KanbanBoardContext,
  type KanbanBoardContextValue,
  type KanbanCardProps,
  type KanbanColumnProps,
  useKanbanBoard,
} from './context.ts';
import { KanbanCard } from './KanbanCard.tsx';
import { KanbanColumn } from './KanbanColumn.tsx';

// TODO(burdon): Rename Kanban.

//
// Root
//

const KANBAN_BOARD_ROOT = 'KanbanBoard.Root';

type KanbanBoardRootProps = PropsWithChildren<
  {
    kanban: Kanban.Kanban;
    /** Required when providing context; Root derives columnFieldPath, pivotFieldId, getPivotAttributes from kanban + projection. */
    projection: ProjectionModel;
    /** Atom of items (e.g. from AtomQuery for DB, or Atom.make([]) for in-memory). */
    items: Atom.Atom<Obj.Unknown[]>;
    onCardAdd?: (columnValue: string | undefined) => string | undefined;
    onCardRemove?: (card: Obj.Unknown) => void;
    readonly?: boolean;
  } & Pick<KanbanBoardContextValue, 'change' | 'itemTile'> &
    ComponentPropsWithoutRef<'div'>
>;

export const KanbanBoardRoot = ({
  children,
  kanban,
  projection,
  items,
  change,
  itemTile = KanbanCard,
  onCardAdd,
  onCardRemove,
  readonly = false,
}: KanbanBoardRootProps) => {
  const registry = useContext(RegistryContext);
  const { t } = Hooks.useTranslation(KanbanNamespace.key);
  const model = useKanbanBoardModel(kanban, projection, items, registry);
  const columns = model?.getColumns?.() ?? [];
  const [view] = useObject(kanban?.spec.kind === 'view' ? kanban.spec.view : undefined);
  const pivotFieldId = view?.projection?.pivotFieldId;
  const columnFieldPath = useMemo(() => {
    // Items-variant kanbans use the property name itself as the pivot field
    // (no view/projection translation layer); an empty one means the arrangement alone places cards.
    if (kanban?.spec.kind === 'items') {
      return kanban.spec.pivotField === '' ? undefined : kanban.spec.pivotField;
    }
    if (pivotFieldId === undefined || !projection) {
      return undefined;
    }

    return projection.tryGetFieldProjection(pivotFieldId)?.props.property;
  }, [kanban?.spec, projection, pivotFieldId]);

  const getPivotAttributes = useCallback<KanbanBoardContextValue['getPivotAttributes']>(
    (columnValue) => {
      if (columnValue === KanbanConstants.UNCATEGORIZED_VALUE) {
        return KanbanConstants.UNCATEGORIZED_ATTRIBUTES;
      }

      const options = projection?.tryGetFieldProjection(pivotFieldId ?? '')?.props.options ?? [];
      const option = options.find((option) => option.id === columnValue);
      return option ?? ({ title: columnValue, color: 'neutral' } as const);
    },
    [projection, pivotFieldId],
  );

  const getColumnOrder = useCallback(() => getOrderFromArrangement(kanban.arrangement), [kanban]);

  if (columns.length === 0) {
    return (
      <Layout.Flex center classNames='flex-1 p-8 text-center text-fg-muted'>
        {t('select-pivot.placeholder')}
      </Layout.Flex>
    );
  }

  return (
    <KanbanBoardContext
      getColumnOrder={getColumnOrder}
      kanbanId={Obj.getURI(kanban)}
      projection={projection}
      columnFieldPath={columnFieldPath}
      pivotFieldId={pivotFieldId}
      getPivotAttributes={getPivotAttributes}
      itemTile={itemTile}
      change={change}
      readonly={readonly}
      onCardAdd={readonly ? undefined : onCardAdd}
      onCardRemove={readonly ? undefined : onCardRemove}
    >
      <Board.Root model={model}>{children}</Board.Root>
    </KanbanBoardContext>
  );
};

KanbanBoardRoot.displayName = KANBAN_BOARD_ROOT;

//
// KanbanBoardContent
//

const KANBAN_BOARD_CONTENT = 'KanbanBoard.Content';

type KanbanBoardContentProps = {};

export const KanbanBoardContent = Util.composable<HTMLDivElement, KanbanBoardContentProps>((props, forwardedRef) => {
  const { model } = useBoard(KANBAN_BOARD_CONTENT);
  const { kanbanId, getColumnOrder, projection, pivotFieldId, change, readonly } = useKanbanBoard(KANBAN_BOARD_CONTENT);

  const columnEventHandler = useKanbanColumnEventHandler({
    listId: `${kanbanId}-columns`,
    getColumnOrder,
    model,
    projection: projection ?? undefined,
    pivotFieldId: pivotFieldId ?? undefined,
    change,
  });

  return (
    <Board.Content
      {...Util.composableProps(props)}
      ref={forwardedRef}
      eventHandler={readonly ? undefined : columnEventHandler}
      Tile={KanbanColumn}
    />
  );
});

KanbanBoardContent.displayName = KANBAN_BOARD_CONTENT;

//
// KanbanBoard
//

export const KanbanBoard = {
  Root: KanbanBoardRoot,
  Content: KanbanBoardContent,
  Column: KanbanColumn,
  Card: KanbanCard,
};

export type { KanbanBoardRootProps as KanbanBoardProps, KanbanCardProps, KanbanColumnProps };
