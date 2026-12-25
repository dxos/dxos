//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import type * as Atom from 'effect/reactivity/Atom';
import React, { Fragment, type ReactNode, useMemo, useState } from 'react';

import * as Breadcrumb from '@dxos/react-ui/Breadcrumb';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type DashboardProps, type Flow, type ResultNode, findNode, flowStates, viewTree } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { DashboardControls } from '../DashboardControls/index.ts';
import { withoutDemos } from '../demos.ts';
import { ResultsCharts } from '../ResultsCharts/index.ts';
import { ResultsTable, ancestorsOf } from '../ResultsTable/index.ts';
import { FlowSummary } from './FlowSummary.tsx';
import { type Structure, TestTree } from './TestTree.tsx';

const CONTENTS = ['table', 'charts'] as const;

export type ResultsContent = (typeof CONTENTS)[number];

const CONTENT_ICON: Record<ResultsContent, string> = {
  table: 'ph--table--regular',
  charts: 'ph--chart-line--regular',
};

const TREE_SIZE = 20;
const MIN_PANE = 12;

/** Below this there is room for the tree or for the results, not both. */
const COLLAPSE_BELOW = '48rem';

type TrailProps = { structure: Structure; nodes: readonly ResultNode[]; onChoose: (id: string | undefined) => void };

/** Where the node shown is in the tree, each step of which can be chosen, up to everything. */
const Trail = ({ structure, nodes, onChoose }: TrailProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { collapsed, setMode } = Splitter.useContext();
  const steps = [{ id: undefined, name: t(`results.all-${structure}.label`) }, ...nodes];
  return (
    <Layout.Flex align='center' gap='xs' classNames='h-8 shrink-0 px-2 border-b border-separator text-sm'>
      {collapsed && (
        <Button.Root
          variant='ghost'
          size='sm'
          iconOnly
          icon='ph--tree-structure--regular'
          label={t('results.browse.label')}
          onClick={() => setMode('start')}
        />
      )}
      <Breadcrumb.Root aria-label={t('results.trail.label')} classNames='min-w-0'>
        <Breadcrumb.List>
          {steps.map(({ id, name }, index) => (
            <Fragment key={id ?? ''}>
              {index > 0 && <Breadcrumb.Separator />}
              <Breadcrumb.Item>
                {index === steps.length - 1 ? (
                  <Breadcrumb.Current>{name}</Breadcrumb.Current>
                ) : (
                  <Breadcrumb.Link asChild>
                    <button type='button' onClick={() => onChoose(id)}>
                      {name}
                    </button>
                  </Breadcrumb.Link>
                )}
              </Breadcrumb.Item>
            </Fragment>
          ))}
        </Breadcrumb.List>
      </Breadcrumb.Root>
    </Layout.Flex>
  );
};

/** The way back from the tree where it covers the results. */
const CloseTree = () => {
  const { t } = useTranslation(QaNamespace.key);
  const { collapsed, setMode } = Splitter.useContext();
  return collapsed ? (
    <Layout.Flex align='center' classNames='h-8 shrink-0 px-2 border-b border-separator'>
      <Button.Root
        variant='ghost'
        size='sm'
        icon='ph--caret-left--regular'
        label={t('results.close-tree.label')}
        onClick={() => setMode('end')}
      />
    </Layout.Flex>
  ) : null;
};

export type ResultsProps = DashboardProps & {
  /** The specs' flows, to nest the tests by them; by where their code is without. */
  flows?: readonly Flow[];
  /** Holds the id of the node chosen in the tree; everything is shown while there is none. */
  chosen: Atom.Writable<string | undefined>;
  content?: ResultsContent;
  /** At the end of the toolbar. */
  actions?: ReactNode;
};

/** Every test beside a tree to choose from: a table of them against runs, or charts of them over time. */
export const Results = ({
  matrix: results,
  view,
  onViewChange,
  selection,
  onSelectionChange,
  flows,
  chosen,
  content: initialContent = 'table',
  actions,
}: ResultsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const structure: Structure = flows ? 'flows' : 'code';
  const [chosenId, setChosenId] = useAtom(chosen);
  const [content, setContent] = useState<ResultsContent>(initialContent);
  const [mode, setMode] = useState<Splitter.RootProps['mode']>('end');
  // A selection names a test, so a run chosen in the chart of a group has nowhere else to live.
  const [ownRunId, setOwnRunId] = useState<string>();
  const runId = selection?.runId ?? ownRunId;

  // A demo is found under the flow it shows, and says nothing of the code it is in.
  const matrix = useMemo(() => (flows ? results : withoutDemos(results)), [results, flows]);
  const { kind, onlyTroubled } = view;
  // Not on the view itself: another measure or axis does not change the tree, which is thousands of nodes.
  const tree = useMemo(
    () => viewTree(matrix, { ...view, kind, onlyTroubled }, flows),
    [matrix, kind, onlyTroubled, flows],
  );
  const states = useMemo(() => flows && flowStates(matrix, flows), [matrix, flows]);
  // A filter can hide the node, and then everything that is left is shown.
  const node = chosenId === undefined ? undefined : findNode(tree, chosenId);
  const path = useMemo(
    () => (node ? [...(ancestorsOf(tree, node.id) ?? []).flatMap((id) => findNode(tree, id) ?? []), node] : []),
    [tree, node],
  );
  const shown = useMemo(() => (!node ? tree : node.type === 'group' ? node.children : [node]), [tree, node]);

  const choose = (id: string | undefined) => {
    setChosenId(id);
    setMode('end');
  };
  const select = (next: DashboardProps['selection']) => {
    setOwnRunId(next?.runId ?? ownRunId);
    onSelectionChange(next);
  };
  const selectRun = (nextRunId: string | undefined, target?: ResultNode) => {
    setOwnRunId(nextRunId);
    if (target?.row) {
      const { testId, stage } = target.row;
      onSelectionChange({ testId, ...(stage === undefined ? {} : { stage }), runId: nextRunId });
    } else if (selection) {
      onSelectionChange({ ...selection, runId: nextRunId });
    }
  };

  const isEmptyFlow = node?.flow !== undefined && node.children.length === 0;
  return (
    <Panel.Root classNames='bg-base-surface'>
      <Panel.Header>
        <DashboardControls
          matrix={matrix}
          view={view}
          onViewChange={onViewChange}
          divides={content === 'table' ? 'axis' : 'charts'}
          start={
            <Toolbar.ToggleGroup
              type='single'
              aria-label={t('results.content.label')}
              value={content}
              onValueChange={(value) => setContent(CONTENTS.find((option) => option === value) ?? content)}
            >
              {CONTENTS.map((option) => (
                <ToggleGroup.Item
                  key={option}
                  value={option}
                  icon={CONTENT_ICON[option]}
                  label={t(`results.content-${option}.label`)}
                />
              ))}
            </Toolbar.ToggleGroup>
          }
          end={actions}
        />
      </Panel.Header>
      <Panel.Body asChild>
        <Splitter.Root
          orientation='horizontal'
          anchor='start'
          resizable
          defaultSize={TREE_SIZE}
          minSize={MIN_PANE}
          collapseBelow={COLLAPSE_BELOW}
          mode={mode}
          onModeChange={setMode}
        >
          <Splitter.Panel position='start'>
            <Layout.Flex column classNames='h-full min-h-0' data-testid='qa.results.tree'>
              <CloseTree />
              <TestTree
                structure={structure}
                tree={tree}
                flowStates={states}
                chosen={chosen}
                chosenId={node?.id}
                onChoose={choose}
              />
            </Layout.Flex>
          </Splitter.Panel>
          <Splitter.ResizeTrigger aria-label={t('results.resize.label')} />
          <Splitter.Panel position='end'>
            <Layout.Flex column classNames='h-full min-h-0 min-w-0' data-testid='qa.results.content'>
              <Trail structure={structure} nodes={path} onChoose={choose} />
              {node?.flow && (
                <FlowSummary
                  node={node}
                  flow={node.flow}
                  state={states?.get(node.flow.id)}
                  onWatch={({ row }) => row && select({ testId: row.testId })}
                />
              )}
              {!isEmptyFlow && (
                <div className='dx-grow'>
                  {content === 'table' ? (
                    <ResultsTable
                      matrix={matrix}
                      view={view}
                      tree={shown}
                      runId={runId}
                      flowStates={states}
                      selection={selection}
                      onSelectionChange={select}
                    />
                  ) : (
                    <ResultsCharts
                      matrix={matrix}
                      view={view}
                      tree={tree}
                      node={node}
                      runId={runId}
                      onChoose={choose}
                      onSelectRun={selectRun}
                    />
                  )}
                </div>
              )}
            </Layout.Flex>
          </Splitter.Panel>
        </Splitter.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

Results.displayName = 'Results';
