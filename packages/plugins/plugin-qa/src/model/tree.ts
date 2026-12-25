//
// Copyright 2026 DXOS.org
//

import { type Cell, type Matrix, type MatrixRow, type TestStatus } from '@dxos/qa';

import { withStageMetrics } from './combine.ts';
import { type Flow, testsByFlow } from './flows.ts';

/** What a group's cell adds up to; a test's or a stage's own cell has no counts. */
export type NodeCell = Cell & { counts?: Record<TestStatus, number> };

export type ResultNode = {
  /** Unique in the tree, and stable across runs. */
  id: string;
  /** A group is a package or a suite in one. */
  type: 'group' | 'test' | 'stage';
  /** A suite with one child suite is folded into it, so this can hold several segments. */
  name: string;
  /** Its full name, on a group that is a package. */
  packageName?: string;
  /** What it stands for, on a group that is a flow of a spec. */
  flow?: Flow;
  variant?: string;
  /** Another variant of the test is beside it, so its name alone does not say which one it is. */
  hasVariants?: true;
  /** The test this is, or is a stage of. */
  row?: MatrixRow;
  /** One per run; null when nothing under this node ran. */
  cells: (NodeCell | null)[];
  children: ResultNode[];
};

/** What a cell shows: one of the fixed measures or a metric by name. */
export type Measure = 'status' | 'score' | 'durationMs' | (string & {});

export const FIXED_MEASURES = ['status', 'score', 'durationMs'] as const;

const SEVERITY: readonly TestStatus[] = ['failed', 'flaky', 'passed', 'skipped'];

/** The status a group shows: the worst of its tests, and skipped only when all of them were. */
export const worstStatus = (statuses: Iterable<TestStatus>): TestStatus => {
  const present = new Set(statuses);
  return SEVERITY.find((status) => present.has(status)) ?? 'skipped';
};

const mean = (values: readonly number[]): number | undefined =>
  values.length === 0 ? undefined : values.reduce((total, value) => total + value, 0) / values.length;

const combine = (cells: readonly (NodeCell | null)[]): NodeCell | null => {
  const present = cells.filter((cell) => cell !== null);
  if (present.length === 0) {
    return null;
  }
  const counts: Record<TestStatus, number> = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  let scoreSum = 0;
  let scored = 0;
  for (const cell of present) {
    for (const status of SEVERITY) {
      counts[status] += cell.counts?.[status] ?? (cell.status === status ? 1 : 0);
    }
    // Weighted by tests, so a group's score does not depend on how its tests are nested.
    const weight = cell.counts
      ? cell.counts.passed + cell.counts.failed + cell.counts.flaky
      : cell.status === 'skipped'
        ? 0
        : 1;
    if (cell.score !== undefined) {
      scoreSum += cell.score * weight;
      scored += weight;
    }
  }
  return {
    status: worstStatus(SEVERITY.filter((status) => counts[status] > 0)),
    ...(scored > 0 ? { score: scoreSum / scored } : {}),
    durationMs: present.reduce((total, { durationMs }) => total + durationMs, 0),
    // Summing one test's memory with another's means nothing, so a group carries no metrics.
    metrics: {},
    counts,
  };
};

/** A group's cells. A flow that one test runs is that test, so it has its metrics too. */
const groupCells = (children: readonly ResultNode[], width: number, flow?: Flow): (NodeCell | null)[] =>
  Array.from({ length: width }, (_, index) => {
    const cell = combine(children.map(({ cells }) => cells[index]));
    const metrics = flow && children.length === 1 ? children[0].cells[index]?.metrics : undefined;
    return cell && metrics ? { ...cell, metrics } : cell;
  });

type Draft = {
  name: string;
  flow?: Flow;
  groups: Map<string, Draft>;
  tests: Map<string, { row?: MatrixRow; stages: MatrixRow[] }>;
};

/** The scope every package of the repository has, which tells none of them apart. */
const SCOPE = '@dxos/';

/** A package's name as a reader says it. */
export const packageLabel = (name: string): string => (name.startsWith(SCOPE) ? name.slice(SCOPE.length) : name);

/** Where a test is, from its package to the suite around it. */
export const parentsLabel = ([owner, ...rest]: readonly string[]): string =>
  rest.length === 0 ? '' : [packageLabel(owner), ...rest.slice(0, -1)].join(' › ');

const makeDraft = (name: string, flow?: Flow): Draft => ({
  name,
  ...(flow ? { flow } : {}),
  groups: new Map(),
  tests: new Map(),
});

type Nesting = {
  width: number;
  metrics: Matrix['metrics'];
  /** Tests take the id of their group, for a tree in which one test has several places. */
  scoped?: boolean;
};

const toNodes = (draft: Draft, prefix: string, nesting: Nesting): ResultNode[] => {
  const { width, metrics, scoped } = nesting;
  const isRoot = prefix === '';
  const groups = [...draft.groups.values()].map((group): ResultNode => {
    let current = group;
    const names = [group.name];
    // A package is never folded, so that every row at the root is one.
    while (!isRoot && current.tests.size === 0 && current.groups.size === 1) {
      [current] = current.groups.values();
      names.push(current.name);
    }
    const id = current.flow?.id ?? [prefix, ...names].join('/');
    const children = toNodes(current, id, nesting);
    return {
      id,
      type: 'group',
      ...(isRoot ? { name: packageLabel(group.name), packageName: group.name } : { name: names.join(' › ') }),
      ...(current.flow ? { flow: current.flow } : {}),
      cells: groupCells(children, width, current.flow),
      children,
    };
  });
  const titles = [...draft.tests.values()].map(({ row }) => row?.path.at(-1));
  const tests = [...draft.tests].flatMap(([testId, { row, stages }]): ResultNode[] => {
    const id = scoped ? `${prefix}/${testId}` : testId;
    return row
      ? [
          {
            id,
            type: 'test',
            name: row.path.at(-1) ?? testId,
            ...(row.variant ? { variant: row.variant } : {}),
            ...(titles.filter((title) => title === row.path.at(-1)).length > 1 ? { hasVariants: true as const } : {}),
            row,
            cells: row.cells.map(
              (cell, index) =>
                cell &&
                withStageMetrics(
                  cell,
                  stages.map(({ cells }) => cells[index]),
                  metrics,
                ),
            ),
            children: stages.map((stage) => ({
              id: `${id}/${stage.stage}`,
              type: 'stage',
              name: stage.stage ?? '',
              row: stage,
              cells: [...stage.cells],
              children: [],
            })),
          },
        ]
      : [];
  });
  return [...groups, ...tests];
};

const addRow = ({ tests }: Draft, row: MatrixRow) => {
  const entry = tests.get(row.testId) ?? { stages: [] };
  tests.set(row.testId, entry);
  if (row.stage === undefined) {
    entry.row = row;
  } else {
    entry.stages.push(row);
  }
};

const byName = (left: ResultNode, right: ResultNode) => left.name.localeCompare(right.name);

type TreeSource = Pick<Matrix, 'rows' | 'runs' | 'metrics'>;

/** Nests the matrix's rows by path: packages, then suites, then tests, then stages. */
export const buildTree = ({ rows, runs, metrics }: TreeSource): ResultNode[] => {
  const root = makeDraft('');
  for (const row of rows) {
    let current = root;
    for (const segment of row.path.slice(0, -1)) {
      let next = current.groups.get(segment);
      if (!next) {
        next = makeDraft(segment);
        current.groups.set(segment, next);
      }
      current = next;
    }
    addRow(current, row);
  }
  return toNodes(root, '', { width: runs.length, metrics }).sort(byName);
};

/** Nests the matrix's rows by the specs' flows: packages, then flows, whether or not anything ran, then their tests. */
export const buildFlowTree = ({ rows, runs, metrics }: TreeSource, flows: readonly Flow[]): ResultNode[] => {
  const root = makeDraft('');
  const tests = testsByFlow(rows, flows);
  for (const flow of flows) {
    const owner = root.groups.get(flow.package) ?? makeDraft(flow.package);
    root.groups.set(flow.package, owner);
    const group = makeDraft(flow.title, flow);
    owner.groups.set(flow.id, group);
    for (const row of tests.get(flow.id) ?? []) {
      addRow(group, row);
    }
  }
  return toNodes(root, '', { width: runs.length, metrics, scoped: true }).sort(byName);
};

/** Keeps the tests that match, with the groups above them; `keepEmpty` also keeps a flow that has no test. */
export const filterTree = (
  nodes: readonly ResultNode[],
  keep: (test: ResultNode) => boolean,
  keepEmpty = false,
): ResultNode[] =>
  nodes.flatMap((node) => {
    if (node.type !== 'group') {
      return keep(node) ? [node] : [];
    }
    if (keepEmpty && node.flow && node.children.length === 0) {
      return [node];
    }
    const children = filterTree(node.children, keep, keepEmpty);
    return children.length === 0
      ? []
      : [
          {
            ...node,
            children,
            cells: groupCells(children, node.cells.length, node.flow),
          },
        ];
  });

/** Whether a test failed or was flaky in any run shown. */
export const isTroubled = ({ cells }: ResultNode): boolean =>
  cells.some((cell) => cell?.status === 'failed' || cell?.status === 'flaky');

export type FlatNode = { node: ResultNode; depth: number };

/** The rows on screen: the children of a collapsed node are left out. */
export const flattenTree = (nodes: readonly ResultNode[], expanded: ReadonlySet<string>, depth = 0): FlatNode[] =>
  nodes.flatMap((node) => [
    { node, depth },
    ...(expanded.has(node.id) ? flattenTree(node.children, expanded, depth + 1) : []),
  ]);

export const findNode = (nodes: readonly ResultNode[], id: string): ResultNode | undefined => {
  for (const node of nodes) {
    const found = node.id === id ? node : findNode(node.children, id);
    if (found) {
      return found;
    }
  }
  return undefined;
};

/** The node of a test or of its stage: the first, in a tree that has it in several places. */
export const findSelection = (
  nodes: readonly ResultNode[],
  { testId, stage }: { testId: string; stage?: string },
): ResultNode | undefined => {
  for (const node of nodes) {
    const found =
      node.row?.testId === testId && node.row.stage === stage ? node : findSelection(node.children, { testId, stage });
    if (found) {
      return found;
    }
  }
  return undefined;
};

/** The metrics that any cell under a node has, by how often they appear. */
export const metricNames = (node: ResultNode): string[] => {
  const seen = new Map<string, number>();
  const visit = ({ cells, children }: ResultNode) => {
    for (const cell of cells) {
      for (const name of Object.keys(cell?.metrics ?? {})) {
        seen.set(name, (seen.get(name) ?? 0) + 1);
      }
    }
    children.forEach(visit);
  };
  visit(node);
  return [...seen].sort(([, left], [, right]) => right - left).map(([name]) => name);
};
