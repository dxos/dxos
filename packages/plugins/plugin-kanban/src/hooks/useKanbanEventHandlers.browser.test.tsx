//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { renderHook } from '@testing-library/react';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import React, { type PropsWithChildren } from 'react';
import { beforeEach, describe, test } from 'vitest';

import { DXN, Filter, JsonSchema, Obj, Query, Type } from '@dxos/echo';
import { Format, FormatAnnotation } from '@dxos/echo/Format';
import { PropertyMetaAnnotationId } from '@dxos/echo/internal';
import { type DndData, type DndTileData, resolveDrop } from '@dxos/react-ui-dnd';
import {
  ProjectionModel,
  ViewModel,
  createDirectChangeCallback,
  createEchoChangeCallback as createProjectionChangeCallback,
} from '@dxos/schema';

import { Kanban, KanbanConstants } from '#types';

import { getOrderFromArrangement } from '../util/index.ts';
import { createEchoChangeCallback } from './useEchoChangeCallback.ts';
import { useKanbanBoardModel } from './useKanbanBoardModel.ts';
import { useKanbanColumnEventHandler } from './useKanbanColumnEventHandler.ts';
import { useKanbanItemEventHandler } from './useKanbanItemEventHandler.ts';

const Card = Type.makeObject(DXN.make('com.example.type.kanbanCard', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    status: Schema.Literals(['todo', 'doing', 'done']).pipe(
      FormatAnnotation.set(Format.TypeFormat.SingleSelect),
      Schema.annotate({
        title: 'Status',
        [PropertyMetaAnnotationId]: {
          singleSelect: {
            options: [
              { id: 'todo', title: 'To do', color: 'blue' },
              { id: 'doing', title: 'Doing', color: 'amber' },
              { id: 'done', title: 'Done', color: 'green' },
            ],
          },
        },
      }),
      Schema.optional,
    ),
  }),
);

type Card = Type.InstanceType<typeof Card>;

const COLUMNS = ['todo', 'doing', 'done'];

describe('kanban event handlers', () => {
  let registry: Registry.AtomRegistry;
  let kanban: Kanban.Kanban;
  let projection: ProjectionModel;
  let cards: Record<string, Card>;

  beforeEach(() => {
    registry = Registry.make();
    cards = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'x'].map((title) => [
        title,
        Obj.make(Card, { title, status: title === 'x' ? 'doing' : 'todo' }),
      ]),
    );
    const jsonSchema = JsonSchema.toJsonSchema(Card) as Parameters<typeof createDirectChangeCallback>[1];
    const view = ViewModel.make({ query: Query.select(Filter.type(Card)), jsonSchema, pivotFieldName: 'status' });
    kanban = Kanban.make({
      view,
      arrangement: {
        order: COLUMNS,
        columns: {
          todo: { ids: ['a', 'b', 'c', 'd'].map((title) => cards[title].id) },
          doing: { ids: [cards.x.id] },
          done: { ids: [] },
        },
      },
    });
    projection = new ProjectionModel({
      registry,
      view,
      baseSchema: jsonSchema,
      // The view is an ECHO object, the schema a plain one.
      change: {
        ...createDirectChangeCallback(view.projection, jsonSchema),
        projection: createProjectionChangeCallback(view).projection,
      },
    });
  });

  const setup = () => {
    const wrapper = ({ children }: PropsWithChildren) => (
      <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>
    );
    const itemsAtom = Atom.make<Card[]>(() => Object.values(cards));
    const change = createEchoChangeCallback<Card>(kanban);
    const { result } = renderHook(
      () => {
        const model = useKanbanBoardModel(kanban, projection, itemsAtom, registry);
        const useItems = (columnValue: string) =>
          useKanbanItemEventHandler({
            listId: `cards-${columnValue}`,
            column: { columnValue, ids: [] },
            columnFieldPath: 'status',
            model,
            change,
          });
        return {
          model,
          todo: useItems('todo'),
          otherTodo: useItems('todo'),
          doing: useItems('doing'),
          columns: useKanbanColumnEventHandler({
            listId: 'columns',
            getColumnOrder: () => getOrderFromArrangement(kanban.arrangement),
            model,
            projection,
            pivotFieldId: kanban.spec.kind === 'view' ? kanban.spec.view.target?.projection.pivotFieldId : undefined,
            change,
          }),
        };
      },
      { wrapper },
    );

    const titles = (columnValue: string) =>
      kanban.arrangement.columns[columnValue].ids
        .map((id) => Object.values(cards).find((card) => card.id === id)?.title)
        .join('');
    const order = () => result.current.model.getColumns().map(({ columnValue }) => columnValue);
    return { result, titles, order };
  };

  const cardTile = (title: string, containerId = 'todo'): DndTileData<Card> => ({
    type: 'tile',
    containerId,
    id: cards[title].id,
    data: cards[title],
    location: 1,
  });

  const columnTile = (columnValue: string): DndTileData => ({
    type: 'tile',
    containerId: 'columns',
    id: columnValue,
    data: { columnValue, ids: [] },
    location: 1,
  });

  const gap = (location: number): DndData => ({ type: 'placeholder', containerId: 'todo', location });

  test.for<[string, string, string]>([
    ['a', 'b', 'bacd'],
    ['a', 'c', 'bcad'],
    ['a', 'd', 'bcda'],
    ['d', 'a', 'adbc'],
  ])('card %s dropped on %s in its own column gives %s', ([source, target, expected], { expect }) => {
    const { result, titles } = setup();
    expect(result.current.todo.onDrop?.({ source: cardTile(source), target: cardTile(target) })).toBe(true);
    expect(titles('todo')).toBe(expected);
  });

  test('a card dropped in a gap lands there', ({ expect }) => {
    const { result, titles } = setup();
    expect(result.current.todo.onDrop?.({ source: cardTile('a', result.current.todo.id), target: gap(1.5) })).toBe(
      true,
    );
    expect(titles('todo')).toBe('bacd');
  });

  test('a card dropped where it was writes nothing', ({ expect }) => {
    const { result } = setup();
    const before = JSON.stringify(kanban);
    let updates = 0;
    const unsubscribe = Obj.subscribe(kanban, () => updates++);
    expect(result.current.todo.onDrop?.({ source: cardTile('b', result.current.todo.id), target: gap(1.5) })).toBe(
      true,
    );
    unsubscribe();
    expect(updates).toBe(0);
    expect(JSON.stringify(kanban)).toBe(before);
  });

  test('a card dragged to another column takes its value', async ({ expect }) => {
    const { result, titles } = setup();
    const { todo, doing } = result.current;
    resolveDrop(todo, doing, cardTile('b', todo.id), cardTile('x', doing.id));
    await new Promise((resolve) => setTimeout(resolve));
    expect(titles('todo')).toBe('acd');
    expect(titles('doing')).toBe('xb');
    expect(cards.b.status).toBe('doing');
  });

  test('a card dragged between two views of a column is reordered once', async ({ expect }) => {
    const { result, titles } = setup();
    const { todo, otherTodo } = result.current;
    expect(otherTodo.id).not.toBe(todo.id);
    resolveDrop(todo, otherTodo, cardTile('a', todo.id), cardTile('c', otherTodo.id));
    await new Promise((resolve) => setTimeout(resolve));
    expect(titles('todo')).toBe('bcad');
  });

  test('a card dropped on a column that was just hidden stays as it was', ({ expect }) => {
    const { result, titles } = setup();
    const { doing } = result.current;
    Obj.update(kanban, (kanban) => {
      kanban.arrangement.columns.doing.hidden = true;
    });
    expect(doing.onDrop?.({ source: cardTile('a'), target: { type: 'container', id: doing.id } })).toBe(false);
    expect(cards.a.status).toBe('todo');
    expect(titles('todo')).toBe('abcd');
  });

  test('a column lands in the gap shown', ({ expect }) => {
    const { result, order } = setup();
    const { columns } = result.current;
    expect(columns.onDrop?.({ source: columnTile('todo'), target: columnTile('doing') })).toBe(true);
    expect(order()).toEqual([KanbanConstants.UNCATEGORIZED_VALUE, 'doing', 'todo', 'done']);
  });

  test('reordering columns keeps a hidden one, with its option and its place', ({ expect }) => {
    const { result, order } = setup();
    const optionIds = () => {
      const field = projection.getFieldProjections().find(({ field }) => field.path === 'status');
      return field?.props.options?.map(({ id }) => id);
    };
    Obj.update(kanban, (kanban) => {
      kanban.arrangement.columns.todo.hidden = true;
    });
    expect(order()).toEqual([KanbanConstants.UNCATEGORIZED_VALUE, 'doing', 'done']);

    const { columns } = result.current;
    expect(columns.onDrop?.({ source: columnTile('doing'), target: columnTile('done') })).toBe(true);
    expect(order()).toEqual([KanbanConstants.UNCATEGORIZED_VALUE, 'done', 'doing']);
    expect(optionIds()).toEqual(['todo', 'done', 'doing']);
    expect(kanban.arrangement.order).toEqual(['todo', 'done', 'doing']);
  });

  test('a column reorder that the schema refuses changes nothing', ({ expect }) => {
    const { result, order } = setup();
    const before = order();
    projection.setFieldProjection = () => {
      throw new Error('Schema is not mutable');
    };
    const { columns } = result.current;
    expect(() => columns.onDrop?.({ source: columnTile('todo'), target: columnTile('doing') })).toThrow();
    expect(order()).toEqual(before);
    expect(kanban.arrangement.order).toEqual(COLUMNS);
  });

  test('the uncategorized column stays put', ({ expect }) => {
    const { result, order } = setup();
    const { columns } = result.current;
    const source = columnTile(KanbanConstants.UNCATEGORIZED_VALUE);
    expect(columns.canDrop?.({ source })).toBe(false);
    expect(columns.onDrop?.({ source, target: columnTile('done') })).toBe(false);
    expect(order()).toEqual([KanbanConstants.UNCATEGORIZED_VALUE, ...COLUMNS]);
  });
});
