//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { createMemorySource } from '../../model/index.ts';
import { createObjectGraph, layoutObjectGraph, moreId } from './card-graph.ts';

const node = (id: string) => ({ id, label: id });

const SOURCE = createMemorySource({
  nodes: ['ada', 'acme', 'task-1', 'task-2', 'task-3', 'lone'].map(node),
  references: [
    { source: 'ada', property: 'employer', targets: ['acme'] },
    { source: 'task-1', property: 'assignee', targets: ['ada'] },
    { source: 'task-2', property: 'assignee', targets: ['ada'] },
    { source: 'task-2', property: 'reviewer', targets: ['ada'] },
    { source: 'task-3', property: 'assignee', targets: ['ada'] },
    { source: 'acme', property: 'founder', targets: ['ada'] },
  ],
  relations: [],
});

describe('createObjectGraph', () => {
  test('the object is in the middle, what it points at on its right and what points at it on its left', ({
    expect,
  }) => {
    const graph = createObjectGraph(SOURCE, 'ada');
    const columnOf = (id: string) => graph?.cards.find((card) => card.id === id)?.column;
    expect(columnOf('ada')).toBe(0);
    expect(columnOf('acme')).toBe(1);
    expect(['task-1', 'task-2', 'task-3'].map(columnOf)).toEqual([-1, -1, -1]);
    expect(columnOf('lone')).toBeUndefined();
  });

  test('an object joined both ways stands once, on the right, with a line each way', ({ expect }) => {
    const graph = createObjectGraph(SOURCE, 'ada');
    expect(graph?.cards.filter(({ id }) => id === 'acme')).toHaveLength(1);
    expect(graph?.edges.filter(({ from, to }) => [from, to].includes('acme')).map(({ id }) => id)).toEqual([
      'ada>acme',
      'acme>ada',
    ]);
  });

  test('one line names every property that joins two objects', ({ expect }) => {
    const graph = createObjectGraph(SOURCE, 'ada');
    expect(graph?.edges.find(({ from }) => from === 'task-2')?.label.split(', ')).toHaveLength(2);
  });

  test('past the limit a side counts the objects it leaves out, which have no line', ({ expect }) => {
    const graph = createObjectGraph(SOURCE, 'ada', 2);
    const left = graph?.cards.filter(({ column }) => column === -1) ?? [];
    expect(left.map(({ id, more }) => [id, more])).toEqual([
      ['task-1', undefined],
      ['task-2', undefined],
      [moreId('incoming'), 1],
    ]);
    expect(graph?.edges.some(({ from }) => from === 'task-3')).toBe(false);
  });

  test('an object the source does not have has no graph', ({ expect }) => {
    expect(createObjectGraph(SOURCE, 'nobody')).toBeUndefined();
  });
});

describe('layoutObjectGraph', () => {
  test('the object is at the origin, with a column of cards either side', ({ expect }) => {
    const graph = createObjectGraph(SOURCE, 'ada');
    const [layout] = graph ? layoutObjectGraph(graph).layouts : [];
    const xOf = (id: string) => layout?.elements[id]?.center?.x ?? Number.NaN;
    expect(layout?.elements.ada).toMatchObject({ center: { x: 0, y: 0 } });
    expect(xOf('acme')).toBeGreaterThan(0);
    expect(new Set(['task-1', 'task-2', 'task-3'].map(xOf)).size).toBe(1);
    expect(xOf('task-1')).toBeLessThan(0);
  });
});
