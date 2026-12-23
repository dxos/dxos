//
// Copyright 2023 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, {
  type PropsWithChildren,
  type ReactElement,
  type Ref as ReactRef,
  forwardRef,
  useMemo,
  useState,
} from 'react';

import { Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import { ActionMenu, createMenuAction } from '@dxos/react-ui-menu';
import * as Button from '@dxos/react-ui/Button';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Focus from '@dxos/react-ui/Focus';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { useContainerDebug } from '../../hooks/index.ts';
import { Mosaic, type MosaicContainerProps, type MosaicStackProps, type MosaicTileProps } from '../Mosaic/index.ts';
import { BoardColumnProvider, useBoardColumn } from './BoardColumnContext.ts';
import { useBoard } from './BoardContext.ts';
import { BoardItem } from './Item.tsx';

type BoardColumnProps<TColumn = any> = Pick<
  MosaicTileProps<TColumn>,
  'classNames' | 'location' | 'data' | 'debug' | 'draggable'
>;

//
// Column Root
//

const BOARD_COLUMN_ROOT_NAME = 'Board.Column.Root';

type BoardColumnRootProps<TColumn = any> = PropsWithChildren<BoardColumnProps<TColumn>> & {
  // Pass the actual button element (not a ref). Refs don't trigger re-renders, so reading
  // `ref.current` at render time leaves Mosaic.Tile's `dragHandle` prop null forever.
  // Consumers should track this with `useState` and a callback ref on `Board.Column.Header`.
  dragHandle?: HTMLButtonElement | null;
};

const BoardColumnRootInner = Util.composable<HTMLDivElement, BoardColumnRootProps>(
  ({ classNames, children, location, data, debug, draggable, dragHandle, ...rest }, forwardedRef) => {
    const { model, navigation } = useBoard(BOARD_COLUMN_ROOT_NAME);
    const className = mx(
      'group/column',
      // The cards' own surface, so a column reads as one raised panel holding them.
      'dx-fill md:w-card-default-width snap-center rounded-md bg-card-surface',
      'overflow-hidden',
      classNames,
    );

    return (
      <Mosaic.Tile
        asChild
        location={location}
        id={model.getColumnId(data)}
        data={data}
        debug={debug}
        draggable={draggable}
        dragHandle={dragHandle}
      >
        {navigation === 'grid' ? (
          // A panel, not a stop: the board's grid moves between the cards themselves, so a column must not take the
          // arrow keys for its own; the inset shadow is the separator edge `Focus.Group`'s `border` draws.
          <div
            {...rest}
            data-testid='board-column'
            className={mx(className, 'shadow-[inset_0_0_0_1px_var(--color-separator)]')}
            ref={forwardedRef}
          >
            <BoardColumnProvider column={data}>{children}</BoardColumnProvider>
          </div>
        ) : (
          <Focus.Group {...rest} data-testid='board-column' border classNames={className} ref={forwardedRef}>
            <BoardColumnProvider column={data}>{children}</BoardColumnProvider>
          </Focus.Group>
        )}
      </Mosaic.Tile>
    );
  },
);

BoardColumnRootInner.displayName = BOARD_COLUMN_ROOT_NAME;

const BoardColumnRoot = BoardColumnRootInner as <TColumn = unknown>(
  props: BoardColumnRootProps<TColumn> & { ref?: ReactRef<HTMLDivElement> },
) => ReactElement;

//
// Column Header
//

const BOARD_COLUMN_HEADER_NAME = 'Board.Column.Header';

type BoardColumnHeaderProps = {
  label: string;
  /** The column's drag handle; a column that cannot be moved (e.g. uncategorized) omits it and keeps its space. */
  dragHandleRef?: ReactRef<HTMLButtonElement>;
};

const BoardColumnHeader = Util.composable<HTMLDivElement, BoardColumnHeaderProps>(
  ({ label, dragHandleRef, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { model } = useBoard(BOARD_COLUMN_HEADER_NAME);
    const column = useBoardColumn();
    const columnMenuItems = useMemo(
      () =>
        column != null && model.onColumnDelete
          ? [
              createMenuAction('delete-column', () => model.onColumnDelete?.(column), {
                label: t('delete-menu.label'),
                icon: 'ph--trash--regular',
              }),
            ]
          : [],
      [column, model.onColumnDelete, t],
    );

    return (
      <>
        {/* TODO(burdon): Use Card.Header. */}
        <Toolbar.Root
          {...Util.composableProps(props, { classNames: 'gap-0' })}
          data-testid='board-column-header'
          ref={forwardedRef}
        >
          {dragHandleRef ? (
            <DragHandle.DragHandle ref={dragHandleRef} data-testid='mosaicBoard.columnDragHandle' />
          ) : (
            <Layout.Block />
          )}
          <Toolbar.Text classNames='grow px-0' data-testid='mosaicBoard.columnTitle'>
            {label}
          </Toolbar.Text>
          {/* TODO(wittjosiah): Reconcile with Card.Menu. */}
          <ActionMenu disabled={!columnMenuItems?.length} actions={columnMenuItems}>
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--dots-three-vertical--regular'
              label={t('action-menu.label')}
            />
          </ActionMenu>
        </Toolbar.Root>
      </>
    );
  },
);

BoardColumnHeader.displayName = BOARD_COLUMN_HEADER_NAME;

//
// Column Body
//

const BOARD_COLUMN_BODY_NAME = 'Board.Column.Body';

type BoardColumnBodyProps<TItem = Obj.Unknown> = Pick<BoardColumnProps, 'data'> &
  Pick<MosaicContainerProps, 'eventHandler' | 'debug'> & {
    Tile?: MosaicStackProps<TItem>['Tile'];
  };

const BoardColumnBodyInner = Util.composable<HTMLDivElement, BoardColumnBodyProps>(
  ({ data, eventHandler, Tile = BoardItem, debug, ...props }, forwardedRef) => {
    const { model, itemProps } = useBoard(BOARD_COLUMN_BODY_NAME);
    const [viewport, setViewport] = useState<HTMLElement | null>(null);
    const items = useAtomValue(model.items(data));

    return (
      <Mosaic.Container
        {...Util.composableProps(props)}
        asChild
        withFocus
        itemProps={itemProps}
        orientation='vertical'
        autoScroll={viewport}
        eventHandler={eventHandler}
        debug={debug}
        ref={forwardedRef}
      >
        <ScrollArea.Root orientation='vertical'>
          {/* A gutter Container as the viewport, as Dialog.Body does, so the cards clear the column's edges and the thumb sits in the end gutter. */}
          {/* Scroll padding: a card scrolled into view stops the stack's own leading inset short of the edge, not flush with it. */}
          <ScrollArea.Viewport asChild classNames='snap-y md:snap-none scroll-py-2.5' ref={setViewport}>
            <Layout.Container gutter='sm'>
              <Mosaic.Stack items={items} getId={model.getItemId} Tile={Tile} />
            </Layout.Container>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Mosaic.Container>
    );
  },
);

BoardColumnBodyInner.displayName = BOARD_COLUMN_BODY_NAME;

// Generic over the item, so a board of plain records (not ECHO objects) can pass a typed Tile.
const BoardColumnBody = BoardColumnBodyInner as <TItem = Obj.Unknown>(
  props: BoardColumnBodyProps<TItem> & { ref?: ReactRef<HTMLDivElement> },
) => ReactElement;

//
// Column Footer
//

const BOARD_COLUMN_FOOTER_NAME = 'Board.Column.Footer';

type BoardColumnFooterProps = Util.ThemedClassName & {
  data?: any;
  onAdd?: () => void;
};

const BoardColumnFooter = forwardRef<HTMLDivElement, BoardColumnFooterProps>(
  ({ classNames, data, onAdd }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { model } = useBoard(BOARD_COLUMN_FOOTER_NAME);

    const handleAdd = onAdd ?? (model.onItemCreate && data ? () => void model.onItemCreate?.(data) : undefined);

    return (
      <Toolbar.Root classNames={mx('rounded-b-sm', classNames)} ref={forwardedRef}>
        {handleAdd && (
          <Button.Root
            data-testid='board-column-add-item'
            classNames='group-hover/column:opacity-100 md:opacity-0 transition transition-opacity duration-500'
            variant='ghost'
            icon='ph--plus--regular'
            iconOnly
            label={t('add-item.label')}
            onClick={handleAdd}
          />
        )}
      </Toolbar.Root>
    );
  },
);

BoardColumnFooter.displayName = BOARD_COLUMN_FOOTER_NAME;

//
// DefaultBoardColumn
//

const BOARD_DEFAULT_COLUMN_NAME = 'Board.DefaultColumn';

type DefaultBoardColumnProps = BoardColumnProps & Pick<BoardColumnBodyProps, 'Tile'>;

/** Undefined for a ref that has not loaded, which has no card. */
const getRefId = (ref: Ref.Unknown): string | undefined => ref.target?.id;

const DefaultBoardColumn = forwardRef<HTMLDivElement, DefaultBoardColumnProps>(
  ({ classNames, location, data, debug, draggable, Tile = BoardItem }, forwardedRef) => {
    const { model } = useBoard(BOARD_DEFAULT_COLUMN_NAME);
    const [DebugInfo, debugHandler] = useContainerDebug(debug);
    const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);
    const [column, updateColumn] = useObject(data);

    const cards = useAtomValue(model.items(data));

    const columnId = model.getColumnId(data);
    const eventHandler = useMove<Ref.Unknown | Obj.Unknown>({
      id: useContainerId(columnId),
      listId: columnId,
      ids: cards.map(model.getItemId),
      canDrop: ({ source }) => {
        const item = Ref.isRef(source.data) ? source.data.target : source.data;
        return item != null && Obj.isObject(item) && model.isItem(item);
      },
      onMove: (move, source) => {
        let moved = false;
        updateColumn((column) => {
          moved = moveItems<Ref.Unknown>(column.items, {
            getId: getRefId,
            move,
            insert: () => (Ref.isRef(source.data) ? source.data : Ref.make(source.data)),
          });
        });
        return moved;
      },
      onRelease: (id) =>
        updateColumn((column) => {
          const index = column.items.findIndex((ref: Ref.Unknown) => getRefId(ref) === id);
          if (index !== -1) {
            column.items.splice(index, 1);
          }
        }),
    });

    return (
      <BoardColumnRootInner
        classNames={mx(
          'group/column grid',
          debug
            ? 'grid-rows-[var(--dx-rail-action)_1fr_20rem]'
            : 'grid-rows-[var(--dx-rail-action)_1fr_var(--dx-rail-action)]',
          classNames,
        )}
        location={location}
        data={data}
        draggable={draggable}
        dragHandle={dragHandle}
        ref={forwardedRef}
      >
        <BoardColumnHeader label={(column && Obj.getLabel(column)) ?? data.id} dragHandleRef={setDragHandle} />
        <BoardColumnBody data={data} eventHandler={eventHandler} debug={debugHandler} Tile={Tile} />
        <Layout.Flex column classNames='col-span-full'>
          <BoardColumnFooter data={data} />
          <DebugInfo />
        </Layout.Flex>
      </BoardColumnRootInner>
    );
  },
);

DefaultBoardColumn.displayName = BOARD_DEFAULT_COLUMN_NAME;

//
// BoardColumn
//

export const BoardColumn = {
  Root: BoardColumnRoot,
  Header: BoardColumnHeader,
  Body: BoardColumnBody,
  Footer: BoardColumnFooter,
};

export { DefaultBoardColumn };

export { type BoardColumnProps };
