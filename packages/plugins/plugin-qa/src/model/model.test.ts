//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { infoOf, trendLineOf, trendOf, valueOf } from './measure.ts';
import { type ResultNode, buildTree, filterTree, findNode, flattenTree, isTroubled, parentsLabel } from './tree.ts';

const matrix = Effect.runSync(makeMemoryClient(seedReports()).getMatrix({}));
const tree = buildTree(matrix);

const byName = (nodes: readonly ResultNode[], name: string): ResultNode | undefined =>
  nodes.flatMap((node) => (node.name === name ? [node] : (byName(node.children, name) ?? []))).at(0);

describe('tree', () => {
  test('nests packages, suites, tests and stages', ({ expect }) => {
    expect(tree.map(({ name }) => name)).toContain('composer-app');
    const flow = byName(tree, 'Projects with tasks');
    expect(flow?.type).toBe('test');
    expect(flow?.children.map(({ type, name }) => `${type}:${name}`)).toContain('stage:open project');
  });

  test('every root is a package, named without the scope they share', ({ expect }) => {
    expect(tree.map(({ name }) => name)).toEqual([
      'assistant-e2e',
      'composer-app',
      'composer-e2e',
      'echo',
      'echo-client',
      'react-ui',
    ]);
    expect(tree.every(({ name, packageName }) => packageName === `@dxos/${name}`)).toBe(true);
    expect(tree.at(-1)?.children.map(({ name }) => name)).toEqual(['Button']);
    expect(parentsLabel(['@dxos/echo', 'Query', 'filters by type'])).toBe('echo › Query');
  });

  test('a test says when a variant of it is beside it', ({ expect }) => {
    expect(byName(tree, 'creates a space')).toMatchObject({ variant: 'chromium', hasVariants: true });
    expect(byName(tree, 'sends a reply')?.hasVariants).toBeUndefined();
  });

  test('a group shows the worst status under it and how many tests had it', ({ expect }) => {
    const inbox = byName(tree, 'composer-e2e');
    const last = inbox?.cells.at(-1);
    expect(last?.status).toBe('failed');
    expect(last?.counts?.failed).toBe(1);
    expect(last?.score).toBeLessThan(1);
  });

  test('a group whose tests did not run has no cell', ({ expect }) => {
    expect(byName(tree, 'composer-app')?.cells.filter((cell) => cell === null)).toHaveLength(1);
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

  test('a trend line follows a step, crosses a gap and widens with the noise', ({ expect }) => {
    const noise = (index: number) => (index % 2 === 0 ? 5 : -5);
    const steady = Array.from({ length: 30 }, (_, index) => 100 + noise(index));
    const line = trendLineOf(steady, { unit: 'ms' });
    expect(line.every((point) => point && Math.abs(point.value - 100) < 2)).toBe(true);
    const isWithin = (point: (typeof line)[number], value: number) =>
      point && value >= point.low && value <= point.high;
    expect(steady.every((value, index) => isWithin(line[index], value))).toBe(true);

    const stepped = steady.map((value, index) => (index === 10 ? undefined : index < 15 ? value : value + 100));
    const [before, , gap, after] = [3, 9, 10, 27].map((index) => trendLineOf(stepped, { unit: 'ms' })[index]);
    expect(before?.value).toBeCloseTo(100, -1);
    expect(gap).toBeDefined();
    expect(after?.value).toBeCloseTo(200, -1);
  });

  test('a trend line stays within what the measure can be, and needs a few runs', ({ expect }) => {
    const scores = [1, 1, 1, 0.2, 1, 1, 1];
    const line = trendLineOf(scores, { unit: 'ratio' });
    expect(line.every((point) => point && point.low >= 0 && point.high <= 1)).toBe(true);
    expect(trendLineOf([1, 2, 3, 4], { unit: 'ms' })).toEqual([]);
    expect(trendLineOf([undefined, 1, 1, 1, 1, 1], { unit: 'ms' })[0]).toBeUndefined();
  });

  test('a test that varies a lot has to move more than one that does not', ({ expect }) => {
    const later = (values: number[]) => [...values, ...values.map((value) => value * 1.2)];
    expect(trendOf(later([1000, 1010, 990, 1005, 995, 1000]), { unit: 'ms' }).direction).toBe('worse');
    expect(trendOf(later([1000, 1400, 950, 1450, 1000, 1100]), { unit: 'ms' }).direction).toBe('flat');
  });
});
