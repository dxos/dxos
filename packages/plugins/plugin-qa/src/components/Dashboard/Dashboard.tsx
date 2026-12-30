//
// Copyright 2026 DXOS.org
//

import { useAtom, useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import React, { type ReactNode, useContext, useMemo } from 'react';

import { type Matrix, QaService } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Design, type Flow } from '#model';

import { FLOWS } from '../../model/flow-index.ts';
import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { Overview, type OverviewProps } from '../Overview/index.ts';
import { overviewLayout, savedLayout } from '../Overview/layout.ts';
import { queriesOf } from '../queries.ts';
import { Results } from '../Results/index.ts';
import { TestDetailPanel } from '../TestDetail/index.ts';
import { savedView } from '../view-store.ts';
import { DemosDashboard } from './DemosDashboard.tsx';
import { Reading, lastRead } from './Reading.tsx';

export type QaDashboardProps = {
  client: QaService.Reader;
  design: Design;
  /** Leads to another dashboard. */
  onOpen?: (design: Design) => void;
  /** The specs' flows; those of this repository by default. */
  flows?: readonly Flow[];
};

type LoadedProps = Required<Pick<QaDashboardProps, 'client' | 'flows'>> &
  Pick<QaDashboardProps, 'onOpen'> & { design: Exclude<Design, 'demos'>; matrix: Matrix; actions: ReactNode };

type MainOverviewProps = Pick<LoadedProps, 'client'> & Omit<OverviewProps, 'current'>;

/** The overview, with how every test of main last went. */
const MainOverview = ({ client, ...props }: MainOverviewProps) => {
  const result = useAtomValue(queriesOf(client).current);
  const counts = lastRead(result)?.value;
  const problem = AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onError: QaService.describeFailure,
    onDefect: (defect) => String(defect),
    onSuccess: () => undefined,
  });
  return <Overview {...props} current={{ counts, problem }} />;
};

const Loaded = ({ client, design, flows, matrix, actions, onOpen }: LoadedProps) => {
  const registry = useContext(RegistryContext);
  const queries = queriesOf(client);
  const [view, setView] = useAtom(savedView);
  const [selection, setSelection] = useAtom(queries.selection(design));
  const [runId, setRunId] = useAtom(queries.chosenRun);
  const [saved, save] = useAtom(savedLayout);
  const layout = useMemo(() => overviewLayout(saved), [saved]);
  const handleOpen = (next: Design, nodeId?: string) => {
    registry.set(queries.chosen(next), nodeId);
    onOpen?.(next);
  };
  return (
    <Layout.Flex grow classNames='@container min-w-0'>
      {/* A narrow plank has room for one of the two, and the detail closes back to the dashboard. */}
      <Layout.Flex grow classNames={selection ? 'hidden min-w-0 @4xl:flex' : 'min-w-0'}>
        {design === 'overview' ? (
          <MainOverview
            client={client}
            matrix={matrix}
            flows={flows}
            layout={layout}
            onLayoutChange={({ items }) => save(items)}
            runId={runId}
            onRunChange={setRunId}
            selection={selection}
            onSelectionChange={setSelection}
            onOpen={handleOpen}
            actions={actions}
          />
        ) : (
          <Results
            matrix={matrix}
            view={view}
            onViewChange={setView}
            flows={design === 'flows' ? flows : undefined}
            chosen={queries.chosen(design)}
            toggled={queries.toggled(design)}
            selection={selection}
            onSelectionChange={setSelection}
            actions={actions}
          />
        )}
      </Layout.Flex>
      {selection && (
        <Layout.Flex classNames='w-full @4xl:w-md shrink-0 border-s border-separator'>
          <TestDetailPanel client={client} selection={selection} onSelectionChange={setSelection} />
        </Layout.Flex>
      )}
    </Layout.Flex>
  );
};

/** The dashboards of results: the overview of main, and the others of the branches the reader chose. */
const ResultsDashboard = ({ client, design, onOpen, flows }: Omit<LoadedProps, 'matrix' | 'actions'>) => {
  const { t } = useTranslation(QaNamespace.key);
  const { matrix, mainMatrix } = queriesOf(client);
  const { onlyMain } = useAtomValue(savedView);
  const isMain = onlyMain || design === 'overview';
  return (
    <Reading
      atom={isMain ? mainMatrix : matrix}
      title={t('dashboard.error.title')}
      describe={QaService.describeFailure}
    >
      {(matrix, actions) =>
        // Without runs of main, the table is still there to choose the other branches in.
        matrix.runs.length === 0 && (design === 'overview' || !isMain) ? (
          <Status.Empty icon='ph--check-square-offset--regular'>{t('dashboard.empty.message')}</Status.Empty>
        ) : (
          <CommitsProvider client={client} runs={matrix.runs}>
            <Loaded client={client} design={design} flows={flows} matrix={matrix} onOpen={onOpen} actions={actions} />
          </CommitsProvider>
        )
      }
    </Reading>
  );
};

/** One dashboard over the service, with what is chosen in it beside it. */
export const QaDashboard = ({ client, design, onOpen, flows = FLOWS }: QaDashboardProps) =>
  design === 'demos' ? (
    <DemosDashboard client={client} flows={flows} />
  ) : (
    <ResultsDashboard client={client} design={design} onOpen={onOpen} flows={flows} />
  );

QaDashboard.displayName = 'QaDashboard';
