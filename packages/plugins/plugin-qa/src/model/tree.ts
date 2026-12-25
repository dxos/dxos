//
// Copyright 2026 DXOS.org
//

import { type Cell, type Matrix, type MatrixRow, type TestStatus } from '@dxos/qa';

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

type Draft = { name: string; groups: Map<string, Draft>; tests: Map<string, { row?: MatrixRow; stages: MatrixRow[] }> };

/** The scope every package of the repository has, which tells none of them apart. */
const SCOPE = '@dxos/';

/** A package's name as a reader says it. */
export const packageLabel = (name: string): string => (name.startsWith(SCOPE) ? name.slice(SCOPE.length) : name);

/** Where a test is, from its package to the suite around it. */
export const parentsLabel = ([owner, ...rest]: readonly string[]): string =>
  rest.length === 0 ? '' : [packageLabel(owner), ...rest.slice(0, -1)].join(' › ');

const makeDraft = (name: string): Draft => ({ name, groups: new Map(), tests: new Map() });

const toNodes = (draft: Draft, prefix: string, width: number): ResultNode[] => {
  const isRoot = prefix === '';
  const groups = [...draft.groups.values()].map((group): ResultNode => {
    let current = group;
    const names = [group.name];
    // A package is never folded, so that every row at the root is one.
    while (!isRoot && current.tests.size === 0 && current.groups.size === 1) {
      [current] = current.groups.values();
      names.push(current.name);
    }
    const id = [prefix, ...names].join('/');
    const children = toNodes(current, id, width);
    return {
      id,
      type: 'group',
      ...(isRoot ? { name: packageLabel(group.name), packageName: group.name } : { name: names.join(' › ') }),
      cells: Array.from({ length: width }, (_, index) => combine(children.map(({ cells }) => cells[index]))),
      children,
    };
  });
  const titles = [...draft.tests.values()].map(({ row }) => row?.path.at(-1));
  const tests = [...draft.tests].flatMap(([testId, { row, stages }]): ResultNode[] =>
    row
      ? [
          {
            id: testId,
            type: 'test',
            name: row.path.at(-1) ?? testId,
            ...(row.variant ? { variant: row.variant } : {}),
            ...(titles.filter((title) => title === row.path.at(-1)).length > 1 ? { hasVariants: true as const } : {}),
            row,
            cells: [...row.cells],
            children: stages.map((stage) => ({
              id: `${testId}/${stage.stage}`,
              type: 'stage',
              name: stage.stage ?? '',
              row: stage,
              cells: [...stage.cells],
              children: [],
            })),
          },
        ]
      : [],
  );
  return [...groups, ...tests];
};

/** Nests the matrix's rows by path: packages, then suites, then tests, then stages. */
export const buildTree = ({ rows, runs }: Pick<Matrix, 'rows' | 'runs'>): ResultNode[] => {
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
    const entry = current.tests.get(row.testId) ?? { stages: [] };
    current.tests.set(row.testId, entry);
    if (row.stage === undefined) {
      entry.row = row;
    } else {
      entry.stages.push(row);
    }
  }
  return toNodes(root, '', runs.length).sort((left, right) => left.name.localeCompare(right.name));
};

/** Keeps the tests that match, with the groups above them. */
export const filterTree = (nodes: readonly ResultNode[], keep: (test: ResultNode) => boolean): ResultNode[] =>
  nodes.flatMap((node) => {
    if (node.type !== 'group') {
      return keep(node) ? [node] : [];
    }
    const children = filterTree(node.children, keep);
    return children.length === 0
      ? []
      : [
          {
            ...node,
            children,
            cells: node.cells.map((_, index) => combine(children.map(({ cells }) => cells[index]))),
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
