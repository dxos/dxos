//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import type * as Atom from 'effect/reactivity/Atom';
import React, { Fragment, type ReactNode, useMemo } from 'react';

import * as Breadcrumb from '@dxos/react-ui/Breadcrumb';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import {
  type DashboardProps,
  type Flow,
  type ResultNode,
  findNode,
  fitView,
  flowStates,
  groupByDay,
  viewTree,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { DashboardControls } from '../DashboardControls/index.ts';
import { withoutDemos } from '../demos.ts';
import { ResultsTable, ancestorsOf } from '../ResultsTable/index.ts';
import { FlowSummary } from './FlowSummary.tsx';

type TrailProps = {
  /** What the root holds, which names it. */
  all: 'tests' | 'flows';
  /** From the package to the node in focus. */
  nodes: readonly ResultNode[];
  onFocus: (id: string | undefined) => void;
};

/** What the table is of: everything, or the node in focus and what it is in, each a pill that leads there. */
const Trail = ({ all, nodes, onFocus }: TrailProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const steps = [{ id: undefined, name: t(`results.all-${all}.label`) }, ...nodes];
  return (
    <Layout.Flex align='center' classNames='h-10 shrink-0 px-2 border-b border-separator'>
      <Breadcrumb.Root aria-label={t('results.trail.label')} classNames='min-w-0'>
        <Breadcrumb.List>
          {steps.map(({ id, name }, index) => {
            const isCurrent = index === steps.length - 1;
            return (
              <Fragment key={id ?? ''}>
                {index > 0 && <Breadcrumb.Separator />}
                <Breadcrumb.Item>
                  <button
                    type='button'
                    aria-current={isCurrent ? 'page' : undefined}
                    className={mx(
                      'max-w-80 truncate rounded-full px-2.5 py-0.5 text-sm dx-focus-ring',
                      isCurrent ? 'bg-selected-surface text-fg' : 'text-fg-muted hover:bg-hover-surface',
                    )}
                    onClick={() => onFocus(id)}
                  >
                    {name}
                  </button>
                </Breadcrumb.Item>
              </Fragment>
            );
          })}
        </Breadcrumb.List>
      </Breadcrumb.Root>
    </Layout.Flex>
  );
};

export type ResultsProps = DashboardProps & {
  /** The specs' flows, to nest the tests by them; by where their code is without. */
  flows?: readonly Flow[];
  /** Holds the id of the node in focus; everything is shown while there is none. */
  chosen: Atom.Writable<string | undefined>;
  /** Holds the rows that the reader opened or closed. */
  toggled: Atom.Writable<ReadonlyMap<string, boolean>>;
  /** At the end of the toolbar. */
  actions?: ReactNode;
};

/** Every test in one table against the runs, nested by package or by flow, or only those of a node in focus. */
export const Results = ({
  matrix: results,
  view: requested,
  onViewChange,
  selection,
  onSelectionChange,
  flows,
  chosen,
  toggled,
  actions,
}: ResultsProps) => {
  const [chosenId, setChosenId] = useAtom(chosen);
  // A demo is found under the flow it shows, and says nothing of the code it is in.
  const matrix = useMemo(() => (flows ? results : withoutDemos(results)), [results, flows]);
  const view = useMemo(() => fitView(requested, matrix), [requested, matrix]);
  const { kind, onlyTroubled } = view;
  // By metrics, a column is the latest run that measured one, and no day.
  const isByDay = view.groupByDay && view.axis === 'runs';
  const byDay = useMemo(() => (isByDay ? groupByDay(matrix) : undefined), [matrix, isByDay]);
  // Not on the view itself: another measure or axis does not change the tree, which is thousands of nodes.
  const runTree = useMemo(
    () => viewTree(matrix, { ...view, kind, onlyTroubled }, flows),
    [matrix, kind, onlyTroubled, flows],
  );
  const tree = useMemo(
    () => (byDay ? viewTree(byDay.matrix, { ...view, kind, onlyTroubled }, flows) : runTree),
    [byDay, runTree, kind, onlyTroubled, flows],
  );
  const states = useMemo(() => flows && flowStates(matrix, flows), [matrix, flows]);
  // A filter can hide the node, and then everything that is left is shown.
  const node = chosenId === undefined ? undefined : findNode(tree, chosenId);
  const path = useMemo(
    () => (node ? [...(ancestorsOf(tree, node.id) ?? []).flatMap((id) => findNode(tree, id) ?? []), node] : []),
    [tree, node],
  );
  const shown = useMemo(() => (!node ? tree : node.type === 'group' ? node.children : [node]), [tree, node]);

  const isEmptyFlow = node?.flow !== undefined && node.children.length === 0;
  return (
    <Panel.Root classNames='bg-base-surface'>
      <Panel.Header>
        <DashboardControls matrix={matrix} view={view} onViewChange={onViewChange} end={actions} />
      </Panel.Header>
      <Panel.Body asChild>
        <Layout.Flex column classNames='h-full min-h-0 min-w-0' data-testid='qa.results'>
          <Trail all={flows ? 'flows' : 'tests'} nodes={path} onFocus={setChosenId} />
          {node?.flow && (
            <FlowSummary
              node={node}
              flow={node.flow}
              state={states?.get(node.flow.id)}
              onWatch={({ row }) => row && onSelectionChange({ testId: row.testId })}
            />
          )}
          {!isEmptyFlow && (
            <div className='dx-grow'>
              <ResultsTable
                matrix={byDay?.matrix ?? matrix}
                days={byDay?.days}
                view={view}
                onViewChange={onViewChange}
                tree={shown}
                runTree={byDay && runTree}
                toggled={toggled}
                focusId={node?.id}
                onFocus={setChosenId}
                runId={selection?.runId}
                flowStates={states}
                selection={selection}
                onSelectionChange={onSelectionChange}
              />
            </div>
          )}
        </Layout.Flex>
      </Panel.Body>
    </Panel.Root>
  );
};

Results.displayName = 'Results';
