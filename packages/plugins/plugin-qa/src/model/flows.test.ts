//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type MatrixRow, type TestStatus } from '@dxos/qa';

import { type Flow, flowStates } from './flows.ts';
import { type ResultNode, findSelection } from './tree.ts';
import { DEFAULT_VIEW, viewTree } from './view.ts';

const flow = (test: string, automated: string[] = []): Flow => ({
  id: `org.dxos.app#${test}`,
  test,
  title: `Flow ${test}`,
  package: '@dxos/app',
  file: 'app/spec/APP.mdl',
  automated,
});

const row = (title: string, statuses: (TestStatus | null)[], rest: Partial<MatrixRow> = {}): MatrixRow => ({
  testId: title,
  path: ['@dxos/app-e2e', 'Basic tests', title],
  kind: 'e2e',
  cells: statuses.map((status) => status && { status, durationMs: 1, metrics: {} }),
  ...rest,
});

const FLOWS = [
  flow('QA-1', ['app-e2e:basic.spec.ts#Basic tests › create', 'app-e2e:basic.spec.ts#Basic tests › rename']),
  flow('QA-2', ['app-e2e:basic.spec.ts#Basic tests › create']),
  flow('QA-3', ['app-e2e:basic.spec.ts#Basic tests › never ran']),
  flow('QA-4'),
];

const ROWS = [
  row('create', ['passed', 'passed']),
  row('create', ['passed', 'passed'], { stage: 'open' }),
  row('rename', ['failed', null]),
  row('unrelated', ['failed', 'failed']),
  row('Tour', ['passed', null], { kind: 'demo', flows: ['org.dxos.app#QA-4'] }),
];

const matrix = { runs: [], rows: ROWS, metrics: {}, readAt: '', truncated: false };

const outline = (nodes: readonly ResultNode[], depth = 0): string[] =>
  nodes.flatMap(({ name, children }) => [`${'  '.repeat(depth)}${name}`, ...outline(children, depth + 1)]);

describe('the flows', () => {
  test('hold the tests linked to them, and stay when none is', ({ expect }) => {
    expect(outline(viewTree(matrix, DEFAULT_VIEW, FLOWS))).toEqual([
      'app',
      '  Flow QA-1',
      '    create',
      '      open',
      '    rename',
      '  Flow QA-2',
      '    create',
      '      open',
      '  Flow QA-3',
      '  Flow QA-4',
      '    Tour',
    ]);
  });

  test('a test of two flows has a node in each, and a selection finds the first', ({ expect }) => {
    const tree = viewTree(matrix, DEFAULT_VIEW, FLOWS);
    const ids = tree[0].children.flatMap(({ children }) => children.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(findSelection(tree, { testId: 'create', stage: 'open' })?.id).toBe('org.dxos.app#QA-1/create/open');
  });

  test('a filter drops the flows it leaves empty', ({ expect }) => {
    expect(outline(viewTree(matrix, { ...DEFAULT_VIEW, onlyTroubled: true }, FLOWS))).toEqual([
      'app',
      '  Flow QA-1',
      '    rename',
    ]);
  });

  test('take their state from the last result of each test, and none from a demo', ({ expect }) => {
    expect([...flowStates(matrix, FLOWS).values()]).toEqual(['failing', 'passing', 'notRun', 'manual']);
  });
});
