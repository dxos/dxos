//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { forwardRef, useCallback, useMemo, useState } from 'react';

import { type Database } from '@dxos/echo';
import type * as Markdown from '@dxos/plugin-markdown/Markdown';
import { createContext } from '@dxos/react-hooks';
import { ActionMenu, createMenuAction } from '@dxos/react-ui-menu';
import {
  Board,
  type BoardModel,
  type MosaicContainerProps,
  type MosaicTileProps,
  useBoard,
} from '@dxos/react-ui-mosaic';
import * as Button from '@dxos/react-ui/Button';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Util from '@dxos/react-ui/Util';
import { toHue } from '@dxos/ui-theme';

import { InboxNamespace } from '../../namespace.ts';
import {
  type InboxStackItem,
  StackTile,
  type StackTileData,
  type StackTileOptions,
  getStackTileId,
  toStackTileData,
  useContactLookup,
} from '../InboxStack/index.ts';
import { isMessageGroup } from '../InboxStack/is-message-group.ts';
import { DocumentTile, type DocumentTileData, isDocumentTileData } from './DocumentTile.tsx';

type ContainerHandler = NonNullable<MosaicContainerProps['eventHandler']>;

/** A board column: the unsorted pile, a topic, or the empty column a drop turns into a new topic. */
export type TopicColumn = {
  /** The topic's tag URI for a topic column; a fixed id for the other two. */
  id: string;
  kind: 'unsorted' | 'topic' | 'new';
  label: string;
  hue?: string;
  /** In display (time) order. */
  items: InboxStackItem[];
  /** Documents filed under the topic, shown as cards after its mail. */
  documents?: Markdown.Document[];
};

/** A card's tile data: a mailbox entry or a document. */
type TopicBoardTileData = StackTileData | DocumentTileData;

/** Id of the leftmost column, holding conversations in no topic. */
export const UNSORTED_COLUMN_ID = 'unsorted';

/** Id of the trailing empty column; dropping a card on it starts a topic. */
export const NEW_COLUMN_ID = 'new';

export type TopicBoardProps = Util.ThemedClassName<
  Omit<StackTileOptions, 'getContact'> & {
    id: string;
    /** The unsorted column then the topic columns, in order; the board adds the empty new-topic column itself. */
    columns: TopicColumn[];
    /** Resolves each sender's contact for every card from one query (see `InboxStackProps.db`). */
    db?: Database.Database;
    /** Whether more messages remain beyond those loaded; shows a load button under the unsorted column. */
    hasMore?: boolean;
    onLoadMore?: () => void;
    /** False once loading more has slid the first page out of the window; shows a button to bring it back. */
    atHead?: boolean;
    onJumpToHead?: () => void;
    /** A card was dropped on another column: on a topic, on unsorted (no topic), or on the new column (a new topic). */
    onMove?: (item: InboxStackItem, column: TopicColumn) => void;
    /** A document card was dropped on another column, as `onMove` for mail. */
    onDocumentMove?: (document: Markdown.Document, column: TopicColumn) => void;
    /** Saves an edit of a document card's text; document cards offer Edit only when this is set. */
    onDocumentChange?: (document: Markdown.Document, content: string) => void;
    /** A topic column was dragged to `index` among the topic columns. */
    onColumnMove?: (columnId: string, index: number) => void;
    onColumnDelete?: (columnId: string) => void;
  }
>;

type TopicBoardContextValue = Pick<
  TopicBoardProps,
  'hasMore' | 'onLoadMore' | 'atHead' | 'onJumpToHead' | 'onColumnDelete'
> & {
  boardId: string;
  /** The stack entry a card stands for, by tile id. */
  getItem: (tileId: string) => InboxStackItem | undefined;
  onMove: (item: InboxStackItem, column: TopicColumn) => void;
  onDocumentMove: (document: Markdown.Document, column: TopicColumn) => void;
};

const [TopicBoardContextProvider, useTopicBoardContext] = createContext<TopicBoardContextValue>('TopicBoard');

const isTileData = (data: unknown): data is StackTileData =>
  typeof data === 'object' && data !== null && ('conversationId' in data || 'message' in data);

const isTopicBoardTileData = (data: unknown): data is TopicBoardTileData =>
  isTileData(data) || isDocumentTileData(data);

const getTileId = (data: TopicBoardTileData): string =>
  isDocumentTileData(data) ? data.document.id : getStackTileId(data);

const isTopicColumn = (data: unknown): data is TopicColumn =>
  typeof data === 'object' && data !== null && 'kind' in data && 'items' in data;

const getItemId = (item: InboxStackItem): string => item.id;

/**
 * Horizontally scrolling columns of mailbox cards, one column per topic, with unsorted conversations
 * leftmost and an empty column last. Dragging a card to another column moves its conversation there;
 * dropping one on the empty column starts a topic. Topic columns can be reordered by their handles.
 */
export const TopicBoard = Util.composable<HTMLDivElement, TopicBoardProps>(
  (
    {
      id,
      columns: columnsProp,
      db,
      hasMore,
      onLoadMore,
      atHead = true,
      onJumpToHead,
      onMove,
      onDocumentMove,
      onDocumentChange,
      onColumnMove,
      onColumnDelete,
      tagsAtom,
      starredAtom,
      inboxAtom,
      unreadAtom,
      enableArchive,
      enableIgnoreSender,
      enableCreateTopic,
      searchQuery,
      onContactCreate,
      onAction,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(InboxNamespace.key);
    const getContact = useContactLookup(db);

    const columns = useMemo<TopicColumn[]>(
      () => [...columnsProp, { id: NEW_COLUMN_ID, kind: 'new', label: t('topic-board-new-column.label'), items: [] }],
      [columnsProp, t],
    );

    const tileOptions = useMemo<StackTileOptions>(
      () => ({
        tagsAtom,
        starredAtom,
        inboxAtom,
        unreadAtom,
        enableArchive,
        enableIgnoreSender,
        enableCreateTopic,
        searchQuery,
        getContact,
        onContactCreate,
        // A narrow column reads better sender first: who wrote matters most when sorting by topic.
        senderFirst: true,
        onAction,
      }),
      [
        tagsAtom,
        starredAtom,
        inboxAtom,
        unreadAtom,
        enableArchive,
        enableIgnoreSender,
        enableCreateTopic,
        searchQuery,
        getContact,
        onContactCreate,
        onAction,
      ],
    );

    // Rebuilt with the columns: the board reads columns and cards through atoms, but they derive from props here.
    const model = useMemo<BoardModel<TopicColumn, TopicBoardTileData>>(() => {
      const tiles = new Map(
        columns.map((column): [string, TopicBoardTileData[]] => [
          column.id,
          [
            ...column.items.map((item) => toStackTileData(item, tileOptions)),
            ...(column.documents ?? []).map((document) => ({ document, onChange: onDocumentChange })),
          ],
        ]),
      );
      const columnsAtom = Atom.make(columns);
      const itemsFamily = Atom.family((columnId: string) => Atom.make(tiles.get(columnId) ?? []));
      return {
        getColumnId: (column) => column.id,
        getItemId: getTileId,
        isColumn: isTopicColumn,
        isItem: isTopicBoardTileData,
        columns: columnsAtom,
        items: (column) => itemsFamily(column.id),
        getColumns: () => columns,
        getItems: (column) => tiles.get(column.id) ?? [],
      };
    }, [columns, tileOptions, onDocumentChange]);

    const items = useMemo(
      () => new Map(columns.flatMap((column) => column.items.map((item) => [getItemId(item), item] as const))),
      [columns],
    );
    const getItem = useCallback((tileId: string) => items.get(tileId), [items]);
    const handleMove = useCallback((item: InboxStackItem, column: TopicColumn) => onMove?.(item, column), [onMove]);
    const handleDocumentMove = useCallback(
      (document: Markdown.Document, column: TopicColumn) => onDocumentMove?.(document, column),
      [onDocumentMove],
    );

    // Opening a card opens its message (a conversation's latest), as clicking it in the list does.
    const itemProps = useCallback(
      (tileId: string) => ({
        onActivate: () => {
          const item = items.get(tileId);
          const messageId = item && (isMessageGroup(item) ? item.messages[0]?.id : item.id);
          if (messageId) {
            onAction?.({ type: 'current', messageId });
          }
        },
      }),
      [items, onAction],
    );

    const columnHandler = useMemo<ContainerHandler>(
      () => ({
        id: `${id}/columns`,
        canDrop: ({ source }) => isTopicColumn(source.data) && source.data.kind === 'topic',
        onDrop: ({ source, target }) => {
          // Drop locations count the columns without the dragged one; the unsorted column is always first.
          const rest = columns.filter((column) => column.id !== source.id);
          const at =
            target?.type === 'tile'
              ? rest.findIndex((column) => column.id === target.id) + 1
              : target?.type === 'placeholder'
                ? Math.floor(Number(target.location))
                : rest.length;
          onColumnMove?.(source.id, at - 1);
          return true;
        },
      }),
      [id, columns, onColumnMove],
    );

    const context = useMemo<TopicBoardContextValue>(
      () => ({
        boardId: id,
        getItem,
        onMove: handleMove,
        onDocumentMove: handleDocumentMove,
        hasMore,
        onLoadMore,
        atHead,
        onJumpToHead,
        onColumnDelete,
      }),
      [id, getItem, handleMove, handleDocumentMove, hasMore, onLoadMore, atHead, onJumpToHead, onColumnDelete],
    );

    return (
      <TopicBoardContextProvider {...context}>
        {/* Grid: the arrows move between cards by position, so left and right cross into the neighbouring column. */}
        <Board.Root model={model} navigation='grid' itemProps={itemProps}>
          <Board.Content
            {...Util.composableProps(props)}
            eventHandler={columnHandler}
            Tile={TopicBoardColumn}
            ref={forwardedRef}
          />
        </Board.Root>
      </TopicBoardContextProvider>
    );
  },
);

TopicBoard.displayName = 'TopicBoard';

//
// Column
//

const TOPIC_BOARD_COLUMN_NAME = 'TopicBoard.Column';

const TopicBoardColumn = ({ data: column, location, draggable }: MosaicTileProps<TopicColumn>) => {
  const { t } = Hooks.useTranslation(InboxNamespace.key);
  const { model } = useBoard<TopicColumn, TopicBoardTileData>(TOPIC_BOARD_COLUMN_NAME);
  const { boardId, getItem, onMove, onDocumentMove, hasMore, onLoadMore, atHead, onJumpToHead, onColumnDelete } =
    useTopicBoardContext(TOPIC_BOARD_COLUMN_NAME);
  const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);
  const movable = column.kind === 'topic';

  const eventHandler = useMemo<ContainerHandler>(
    () => ({
      id: `${boardId}/${column.id}`,
      canDrop: ({ source }) => isTopicBoardTileData(source.data),
      // The source column keeps nothing of its own to remove: columns are derived from topic tags, which the drop moves.
      onTake: ({ source }, take) => void take(source.data),
      onDrop: ({ source }) => {
        if (isDocumentTileData(source.data)) {
          const { document } = source.data;
          if (column.documents?.some((candidate) => candidate.id === document.id)) {
            return false;
          }
          onDocumentMove(document, column);
          return true;
        }
        // A card dropped back on its own column is a reorder, and columns keep time order.
        if (column.items.some((item) => getItemId(item) === source.id)) {
          return false;
        }
        const item = getItem(source.id);
        if (!item) {
          return false;
        }
        onMove(item, column);
        return true;
      },
    }),
    [boardId, column, getItem, onMove, onDocumentMove],
  );

  const menuActions = useMemo(
    () =>
      movable && onColumnDelete
        ? [
            createMenuAction('delete-topic', () => onColumnDelete(column.id), {
              label: t('topic-board-delete-column.label'),
              icon: 'ph--trash--regular',
            }),
          ]
        : [],
    [movable, onColumnDelete, column.id, t],
  );

  return (
    <Board.Column.Root
      data={column}
      location={location}
      draggable={draggable && movable}
      dragHandle={dragHandle}
      classNames={
        column.kind === 'new'
          ? 'grid grid-rows-[var(--dx-rail-action)_min-content_1fr]'
          : 'grid grid-rows-[var(--dx-rail-action)_1fr_min-content]'
      }
    >
      <Toolbar.Root classNames='gap-0' data-testid='inbox.topic-board.column-header'>
        {movable ? <DragHandle.DragHandle ref={setDragHandle} /> : <Layout.Block />}
        <Toolbar.Text classNames='grow px-0 flex items-center gap-2 min-w-0'>
          {column.kind === 'topic' ? (
            <Tag.Tag hue={toHue(column.hue)} classNames='min-w-0 truncate'>
              {column.label}
            </Tag.Tag>
          ) : (
            <span className='truncate'>{column.label}</span>
          )}
          {column.kind !== 'new' && (
            <span className='shrink-0 text-sm text-description'>
              {column.items.length + (column.documents?.length ?? 0)}
            </span>
          )}
        </Toolbar.Text>
        {column.kind === 'unsorted' && !atHead && onJumpToHead && (
          <Button.Root
            iconOnly
            variant='ghost'
            icon='ph--arrow-line-up--regular'
            label={t('topic-board-jump-to-head.label')}
            onClick={onJumpToHead}
          />
        )}
        {menuActions.length > 0 && (
          <ActionMenu actions={menuActions}>
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--dots-three-vertical--regular'
              label={t('topic-board-column-menu.label')}
            />
          </ActionMenu>
        )}
      </Toolbar.Root>
      {column.kind === 'new' && (
        <p className='px-3 py-2 text-sm text-description'>{t('topic-board-new-column.description')}</p>
      )}
      <Board.Column.Body<TopicBoardTileData> data={column} eventHandler={eventHandler} Tile={TopicBoardTile} />
      {column.kind === 'unsorted' && hasMore && onLoadMore ? (
        <Toolbar.Root>
          <Button.Root variant='ghost' icon='ph--arrow-down--regular' onClick={onLoadMore}>
            {t('topic-board-load-more.label')}
          </Button.Root>
        </Toolbar.Root>
      ) : (
        column.kind !== 'new' && <div />
      )}
    </Board.Column.Root>
  );
};

TopicBoardColumn.displayName = TOPIC_BOARD_COLUMN_NAME;

//
// Tile
//

/** Dispatches on the card kind: documents render a document tile, mailbox entries a stack tile. */
const TopicBoardTile = forwardRef<HTMLDivElement, MosaicTileProps<TopicBoardTileData>>(
  ({ data, location, current, binding, draggable }, forwardedRef) =>
    isDocumentTileData(data) ? (
      <DocumentTile
        ref={forwardedRef}
        data={data}
        location={location}
        current={current}
        binding={binding}
        draggable={draggable}
      />
    ) : (
      <StackTile
        ref={forwardedRef}
        data={data}
        location={location}
        current={current}
        binding={binding}
        draggable={draggable}
      />
    ),
);

TopicBoardTile.displayName = 'TopicBoard.Tile';
