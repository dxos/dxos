//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  centerColumns,
  columnLinks,
  expandedColumns,
  listOwner,
  nodePorts,
  portElementId,
  selectNode,
} from './columns.ts';
import { createMemorySource } from './memory-source.ts';

// org <-employer- ada -member-> {atlas, beacon}; task -assignee-> ada; doc -Mentions-> ada; atlas -owner-> org.
const source = createMemorySource({
  ports: { Task: ['ref:reviewer', 'ref:assignee'] },
  nodes: ['org', 'ada', 'atlas', 'beacon', 'task', 'doc'].map((id) => ({
    id,
    label: id,
    typename: id === 'task' ? 'Task' : undefined,
  })),
  references: [
    { source: 'ada', property: 'employer', targets: ['org'] },
    { source: 'ada', property: 'projects', array: true, targets: ['atlas', 'beacon'] },
    { source: 'task', property: 'assignee', targets: ['ada'] },
    { source: 'task', property: 'reviewer', targets: ['ada'] },
    { source: 'atlas', property: 'owner', targets: ['org'] },
  ],
  relations: [{ typename: 'Mentions', source: 'doc', target: 'ada' }],
});

describe('centerColumns', () => {
  test('splits single edges into cards and arrays into lists', ({ expect }) => {
    const [ancestors, focus, descendants] = centerColumns(source, ['ada']);
    expect(ancestors.items.map((item) => item.key)).toEqual(['node:task', 'node:doc']);
    expect(focus.selected).toEqual(['ada']);
    expect(descendants.items.map((item) => item.type)).toEqual(['node', 'list']);
    const list = descendants.items[1];
    expect(list.type === 'list' && list.group.nodes).toEqual(['atlas', 'beacon']);
  });

  test('labels incoming references with the property name', ({ expect }) => {
    const [ancestors] = centerColumns(source, ['ada']);
    const task = ancestors.items[0];
    expect(task.type === 'node' && task.anchors[0]).toEqual({
      nodeId: 'ada',
      label: 'assignee',
      kind: 'reference',
      port: 'ref:assignee',
    });
  });

  test('merges a neighbor shared by several focused nodes into one card', ({ expect }) => {
    const [, , descendants] = centerColumns(source, ['ada', 'atlas']);
    const org = descendants.items.find((item) => item.key === 'node:org');
    expect(org?.type === 'node' && org.anchors.map((anchor) => anchor.nodeId)).toEqual(['ada', 'atlas']);
  });
});

describe('expandedColumns', () => {
  test('opens every column on both sides, each node once', ({ expect }) => {
    const columns = expandedColumns(source, ['org']);
    expect(columns.map((column) => column.depth)).toEqual([-2, -1, 0]);
    expect(columns[1].items.map((item) => item.key)).toEqual(['node:ada', 'node:atlas']);
    // Ada is reached again from atlas; she links back but her own ancestors are not opened a second time.
    expect(columns[0].items.map((item) => item.key)).toEqual(['node:task', 'node:doc', 'node:ada']);
  });

  test('stops at a list, since its rows are opened one by one', ({ expect }) => {
    const columns = expandedColumns(source, ['task']);
    expect(columns.map((column) => column.depth)).toEqual([0, 1, 2]);
    expect(columns[2].items.map((item) => item.type)).toEqual(['node', 'list']);
  });

  test('ends on a cycle', ({ expect }) => {
    const cycle = createMemorySource({
      nodes: ['a', 'b'].map((id) => ({ id, label: id })),
      references: [
        { source: 'a', property: 'next', targets: ['b'] },
        { source: 'b', property: 'next', targets: ['a'] },
      ],
    });
    // Each side shows `b`, then `a` once more as the card closing the loop, and opens nothing further.
    const columns = expandedColumns(cycle, ['a']);
    expect(columns.map((column) => column.depth)).toEqual([-2, -1, 0, 1, 2]);
    expect(columns[4].items.map((item) => item.key)).toEqual(['node:a']);
  });
});

describe('selectNode', () => {
  test('center mode re-centers on the clicked node', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const next = selectNode(source, columns, 'center', { columnKey: columns[2].key, nodeId: 'atlas' });
    expect(next).toHaveLength(3);
    expect(next[1].selected).toEqual(['atlas']);
  });

  test('center mode adds to the focus when additive', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const next = selectNode(source, columns, 'center', { columnKey: columns[0].key, nodeId: 'task', additive: true });
    expect(next[1].selected).toEqual(['ada', 'task']);
  });

  test('expand mode appends descendants and truncates on a later click', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const expanded = selectNode(source, columns, 'expand', { columnKey: columns[2].key, nodeId: 'atlas' });
    expect(expanded.map((column) => column.depth)).toEqual([-1, 0, 1, 2]);
    expect(expanded[2].selected).toEqual(['atlas']);
    expect(expanded[3].items.map((item) => item.key)).toEqual(['node:org']);

    const reselected = selectNode(source, expanded, 'expand', { columnKey: expanded[2].key, nodeId: 'beacon' });
    expect(reselected.map((column) => column.depth)).toEqual([-1, 0, 1, 2]);
    expect(reselected[3].items).toHaveLength(0);
  });

  test('selects every target of an array reference at once', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const event = { columnKey: columns[2].key, nodeId: 'atlas', nodeIds: ['atlas', 'beacon'] };
    expect(selectNode(source, columns, 'center', event)[1].selected).toEqual(['atlas', 'beacon']);
    expect(selectNode(source, columns, 'expand', event)[2].selected).toEqual(['atlas', 'beacon']);
  });

  test('expand mode prepends ancestors for a click on the left', ({ expect }) => {
    const columns = centerColumns(source, ['org']);
    const expanded = selectNode(source, columns, 'expand', { columnKey: columns[0].key, nodeId: 'ada' });
    expect(expanded.map((column) => column.depth)).toEqual([-2, -1, 0, 1]);
    expect(expanded[0].items.map((item) => item.key)).toEqual(['node:task', 'node:doc']);
  });
});

describe('nodePorts', () => {
  test('orders fields by the declared ports', ({ expect }) => {
    expect(nodePorts(source, 'task').fields.map((field) => field.label)).toEqual(['reviewer', 'assignee']);
    expect(nodePorts(source, 'ada')).toEqual({
      fields: [
        { port: 'ref:employer', label: 'employer', value: 'org', nodes: ['org'] },
        { port: 'ref:projects', label: 'projects', value: '2', nodes: ['atlas', 'beacon'] },
      ],
      relations: [],
    });
  });
});

describe('empty array references', () => {
  const empty = createMemorySource({
    nodes: [{ id: 'team', label: 'team' }],
    references: [{ source: 'team', property: 'members', array: true, targets: [] }],
  });

  test('keep their field and add no neighbor', ({ expect }) => {
    expect(nodePorts(empty, 'team').fields).toEqual([{ port: 'ref:members', label: 'members', value: '0', nodes: [] }]);
    expect(centerColumns(empty, ['team'])[2].items).toEqual([]);
  });
});

describe('columnLinks', () => {
  test('links ports left to right, falling back to the header port', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const links = columnLinks(columns);
    expect(links).toHaveLength(4);
    const [ancestors, focus, descendants] = columns;
    expect(links[0]).toMatchObject({
      end: [portElementId(focus.key, 'ada', 'in')],
      kind: 'reference',
      active: false,
    });
    expect(links[3]).toMatchObject({
      starts: [[portElementId(focus.key, 'ada', 'ref:projects'), portElementId(focus.key, 'ada', 'out')]],
      end: [portElementId(descendants.key, listOwner('list:ada:ref:projects'), 'in')],
    });
    expect(links[1].starts).toEqual([
      [portElementId(ancestors.key, 'doc', 'rel:Mentions'), portElementId(ancestors.key, 'doc', 'out')],
    ]);
  });

  test('merges edges from one node to the same neighbor into one link', ({ expect }) => {
    const [, , descendants] = centerColumns(source, ['task']);
    expect(descendants.items.map((item) => item.key)).toEqual(['node:ada']);
    const [link] = columnLinks(centerColumns(source, ['task']));
    expect(link.starts.map(([port]) => port.split('|').at(-1))).toEqual(['ref:reviewer', 'ref:assignee']);
  });

  test('marks the link to the step taken as active', ({ expect }) => {
    const columns = centerColumns(source, ['ada']);
    const expanded = selectNode(source, columns, 'expand', { columnKey: columns[2].key, nodeId: 'atlas' });
    const active = columnLinks(expanded).filter((link) => link.active);
    expect(active.map((link) => link.end)).toEqual([
      [portElementId(expanded[2].key, listOwner('list:ada:ref:projects'), 'in')],
    ]);
  });
});
