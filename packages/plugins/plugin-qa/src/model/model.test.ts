//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { infoOf, trendOf, valueOf } from './measure.ts';
import { type ResultNode, buildTree, filterTree, findNode, flattenTree, isTroubled } from './tree.ts';

const matrix = Effect.runSync(makeMemoryClient(seedReports()).getMatrix({}));
const tree = buildTree(matrix);

const byName = (nodes: readonly ResultNode[], name: string): ResultNode | undefined =>
  nodes.flatMap((node) => (node.name === name ? [node] : (byName(node.children, name) ?? []))).at(0);

describe('tree', () => {
  test('nests groups, tests and stages, and folds a group with one child', ({ expect }) => {
    expect(tree.map(({ name }) => name)).toContain('composer-app › perf');
    const flow = byName(tree, 'Projects with tasks');
    expect(flow?.type).toBe('test');
    expect(flow?.children.map(({ type, name }) => `${type}:${name}`)).toContain('stage:open project');
  });

  test('a group shows the worst status under it and how many tests had it', ({ expect }) => {
    const inbox = byName(tree, 'composer-e2e');
    const last = inbox?.cells.at(-1);
    expect(last?.status).toBe('failed');
    expect(last?.counts?.failed).toBe(1);
    expect(last?.score).toBeLessThan(1);
  });

  test('a group whose tests did not run has no cell', ({ expect }) => {
    expect(byName(tree, 'composer-app › perf')?.cells.filter((cell) => cell === null)).toHaveLength(1);
  });

  test('filtering keeps the groups above a match and recounts them', ({ expect }) => {
    const troubled = filterTree(tree, isTroubled);
    expect(byName(troubled, 'filters by type')).toBeUndefined();
    const total = Object.values(byName(troubled, 'composer-e2e')?.cells.at(-1)?.counts ?? {}).reduce((a, b) => a + b);
    expect(total).toBe(1);
  });

  test('only an expanded node shows its children, and ids are unique', ({ expect }) => {
    expect(flattenTree(tree, new Set())).toHaveLength(tree.length);
    const ids: string[] = [];
    const visit = (node: ResultNode) => {
      ids.push(node.id);
      node.children.forEach(visit);
    };
    tree.forEach(visit);
    expect(new Set(ids).size).toBe(ids.length);
    expect(findNode(tree, ids.at(-1)!)?.id).toBe(ids.at(-1));
  });
});

describe('trend', () => {
  const trend = (test: string, stage: string, measure: string) => {
    const node = byName(byName(tree, test)?.children ?? [], stage);
    const info = infoOf(measure, matrix.metrics);
    return trendOf(node?.cells.map((cell) => valueOf(cell, measure)) ?? [], info).direction;
  };

  test('tells a regression, an improvement and noise apart', ({ expect }) => {
    expect(trend('Projects with tasks', 'open project', 'durationMs')).toBe('worse');
    expect(trend('Projects with tasks', 'open project', 'score')).toBe('worse');
    expect(trend('Large document', 'open document', 'cpuMs')).toBe('better');
    expect(trend('Projects with tasks', 'boot', 'durationMs')).toBe('flat');
  });

  test('a test that varies a lot has to move more than one that does not', ({ expect }) => {
    const later = (values: number[]) => [...values, ...values.map((value) => value * 1.2)];
    expect(trendOf(later([1000, 1010, 990, 1005, 995, 1000]), { unit: 'ms' }).direction).toBe('worse');
    expect(trendOf(later([1000, 1400, 950, 1450, 1000, 1100]), { unit: 'ms' }).direction).toBe('flat');
  });
});
