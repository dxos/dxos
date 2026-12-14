//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as EffectEx from '@dxos/effect/EffectEx';

import { type GraphReader, makeGraphReader, queryGraph } from './graph-query.ts';
import { makeTranslate } from './translate.ts';

const translate = makeTranslate({ t: (key) => `t:${key}` });

/** root → space → [doc-1, doc-2 → [section]] plus a few siblings to exercise the limit. */
const makeReader = (): GraphReader => {
  const graph = AppGraph.make({ registry: Registry.make() });
  AppGraph.addNode(graph, {
    id: 'root/space',
    type: 'org.dxos.type.space',
    properties: { label: ['space.label', { ns: 'test' }] },
    nodes: [
      {
        id: 'root/space/doc-1',
        type: 'org.dxos.type.document',
        properties: { label: 'Doc 1' },
        data: { id: 'doc-1' },
        actions: [
          AppGraphNode.makeAction({
            id: 'root/space/doc-1/dxn:org.dxos.operation.markdown.open',
            data: () => Effect.void,
            properties: { label: 'Open', icon: 'ph--file--regular' },
          }),
          AppGraphNode.makeActionGroup({
            id: 'root/space/doc-1/more',
            properties: { label: 'More' },
          }),
        ],
      },
      {
        id: 'root/space/doc-2',
        type: 'org.dxos.type.document',
        properties: { label: 'Doc 2' },
        nodes: [{ id: 'root/space/doc-2/section', type: 'section', properties: { label: 'Section' } }],
      },
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `root/space/extra-${index}`,
        type: 'extra',
        properties: { label: `Extra ${index}` },
      })),
    ],
  });
  AppGraph.addEdge(graph, { source: 'root', target: 'root/space', relation: AppGraphNode.child });
  // Children are added up front here; the live reader's lazy expansion is the connector's concern.
  return { ...makeGraphReader(graph), expand: () => Effect.void };
};

describe('queryGraph', () => {
  test('walks from the root by default, one level deep', async ({ expect }) => {
    const result = await EffectEx.runPromise(queryGraph(makeReader(), translate, {}));
    expect(result.truncated).toBe(false);
    expect(result.nodes.map((node) => node.id)).toEqual(['root', 'root/space']);
    expect(result.nodes[0]).toMatchObject({ depth: 0, childCount: 1 });
    expect(result.nodes[1]).toMatchObject({ parent: 'root', depth: 1, childCount: 7, label: 't:space.label' });
  });

  test('starts at an id, includes actions with their operation, and summarizes the subject', async ({ expect }) => {
    const result = await EffectEx.runPromise(
      queryGraph(makeReader(), translate, { id: 'root/space/doc-1', depth: 0, actions: true }),
    );
    expect(result.nodes).toHaveLength(1);
    const [node] = result.nodes;
    expect(node).toMatchObject({ id: 'root/space/doc-1', label: 'Doc 1', childCount: 0, subject: { id: 'doc-1' } });
    expect(node.actions).toEqual([
      {
        id: 'root/space/doc-1/dxn:org.dxos.operation.markdown.open',
        label: 'Open',
        icon: 'ph--file--regular',
        disabled: undefined,
        operation: 'dxn:org.dxos.operation.markdown.open',
        group: undefined,
      },
      {
        id: 'root/space/doc-1/more',
        label: 'More',
        icon: undefined,
        disabled: undefined,
        operation: undefined,
        group: true,
      },
    ]);
  });

  test('bounds the result by depth and limit', async ({ expect }) => {
    const deep = await EffectEx.runPromise(queryGraph(makeReader(), translate, { id: 'root/space', depth: 2 }));
    expect(deep.nodes.map((node) => node.id)).toContain('root/space/doc-2/section');
    expect(deep.nodes.find((node) => node.id === 'root/space/doc-2/section')).toMatchObject({
      parent: 'root/space/doc-2',
      depth: 2,
    });

    const limited = await EffectEx.runPromise(queryGraph(makeReader(), translate, { id: 'root/space', limit: 3 }));
    expect(limited.nodes).toHaveLength(3);
    expect(limited.truncated).toBe(true);

    // Out-of-range bounds clamp rather than fail.
    const clamped = await EffectEx.runPromise(queryGraph(makeReader(), translate, { depth: 99, limit: 0 }));
    expect(clamped.nodes).toHaveLength(1);
  });

  test('fails with NotFoundError for an unknown id', async ({ expect }) => {
    const error = await EffectEx.runPromise(Effect.flip(queryGraph(makeReader(), translate, { id: 'root/missing' })));
    expect(error._tag).toBe('ViewportNotFoundError');
  });
});
