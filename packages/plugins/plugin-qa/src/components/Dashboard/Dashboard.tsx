//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { type ReactNode, useContext, useMemo } from 'react';

import { type Matrix, QaService } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type DashboardView, type Design, type Flow } from '#model';

import { FLOWS } from '../../model/flow-index.ts';
import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { Overview } from '../Overview/index.ts';
import { overviewLayout, savedLayout } from '../Overview/layout.ts';
import { queriesOf } from '../queries.ts';
import { Results } from '../Results/index.ts';
import { TestDetailPanel } from '../TestDetail/index.ts';
import { savedView } from '../view-store.ts';
import { DemosDashboard } from './DemosDashboard.tsx';
import { Reading } from './Reading.tsx';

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

/** The reader's own choices, with every branch shown after they came from the overview until they choose again. */
const useView = (client: QaService.Reader): [DashboardView, (view: DashboardView) => void] => {
  const [saved, save] = useAtom(savedView);
  const [everyBranch, setEveryBranch] = useAtom(queriesOf(client).everyBranch);
  const view = useMemo(() => ({ ...saved, onlyMain: saved.onlyMain && !everyBranch }), [saved, everyBranch]);
  const change = (next: DashboardView) => {
    if (next.onlyMain === view.onlyMain) {
      save({ ...next, onlyMain: saved.onlyMain });
    } else {
      setEveryBranch(false);
      save(next);
    }
  };
  return [view, change];
};

const Loaded = ({ client, design, flows, matrix, actions, onOpen }: LoadedProps) => {
  const registry = useContext(RegistryContext);
  const queries = queriesOf(client);
  const [view, setView] = useView(client);
  const [selection, setSelection] = useAtom(queries.selection(design));
  const [runId, setRunId] = useAtom(queries.chosenRun);
  const [saved, save] = useAtom(savedLayout);
  const layout = useMemo(() => overviewLayout(saved), [saved]);
  const handleOpen = (next: Design, nodeId?: string) => {
    registry.set(queries.chosen(next), nodeId);
    registry.set(queries.everyBranch, true);
    onOpen?.(next);
  };
  return (
    <Layout.Flex grow classNames='@container min-w-0'>
      {/* A narrow plank has room for one of the two, and the detail closes back to the dashboard. */}
      <Layout.Flex grow classNames={selection ? 'hidden min-w-0 @4xl:flex' : 'min-w-0'}>
        {design === 'overview' ? (
          <Overview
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

/** The dashboards of results: the overview of every branch, and the others of those the reader chose. */
const ResultsDashboard = ({ client, design, onOpen, flows }: Omit<LoadedProps, 'matrix' | 'actions'>) => {
  const { t } = useTranslation(QaNamespace.key);
  const { matrix, mainMatrix } = queriesOf(client);
  const [{ onlyMain }] = useView(client);
  const isMain = onlyMain && design !== 'overview';
  return (
    <Reading
      atom={isMain ? mainMatrix : matrix}
      title={t('dashboard.error.title')}
      describe={QaService.describeFailure}
    >
      {(matrix, actions) =>
        // Without runs of main, the table is still there to choose the other branches in.
        matrix.runs.length === 0 && !isMain ? (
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
