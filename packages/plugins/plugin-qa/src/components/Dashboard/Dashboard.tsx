//
// Copyright 2026 DXOS.org
//

import { useAtomRefresh, useAtomValue } from '@effect/atom-react';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import React, { type ComponentType, useMemo, useState } from 'react';

import { type Matrix, QaService } from '@dxos/qa';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type DashboardProps, type DashboardView, DEFAULT_VIEW, type Design, type Selection } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { ResultsGrid } from '../ResultsGrid/index.ts';
import { ResultsTrends } from '../ResultsTrends/index.ts';
import { ResultsWall } from '../ResultsWall/index.ts';
import { TestDetailPanel } from '../TestDetail/index.ts';

const COMPONENTS: Record<Design, ComponentType<DashboardProps>> = {
  triage: ResultsWall,
  grid: ResultsGrid,
  trends: ResultsTrends,
};

/** Trends draws the metrics of one test, so it opens on the tests that have them. */
const VIEWS: Record<Design, DashboardView> = {
  triage: DEFAULT_VIEW,
  grid: DEFAULT_VIEW,
  trends: { ...DEFAULT_VIEW, axis: 'metrics', kind: 'perf' },
};

type LoadedProps = { client: QaService.Reader; design: Design; matrix: Matrix };

const Loaded = ({ client, design, matrix }: LoadedProps) => {
  const [view, setView] = useState(VIEWS[design]);
  const [selection, setSelection] = useState<Selection>();
  const Design = COMPONENTS[design];
  return (
    <div className='@container dx-grow flex overflow-hidden'>
      {/* A narrow plank has room for one of the two, and the detail closes back to the dashboard. */}
      <div className={selection ? 'flex-1 min-w-0 hidden @4xl:flex' : 'flex-1 min-w-0 flex'}>
        <Design
          matrix={matrix}
          view={view}
          onViewChange={setView}
          selection={selection}
          onSelectionChange={setSelection}
        />
      </div>
      {selection && (
        <div className='w-full @4xl:w-[28rem] shrink-0 flex border-s border-separator'>
          <TestDetailPanel client={client} selection={selection} onSelectionChange={setSelection} />
        </div>
      )}
    </div>
  );
};

export type QaDashboardProps = { client: QaService.Reader; design: Design };

/** One dashboard over the service, with the selected test's detail beside it. */
export const QaDashboard = ({ client, design }: QaDashboardProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const atom = useMemo(() => Atom.make(client.getMatrix({})), [client]);
  const result = useAtomValue(atom);
  const refresh = useAtomRefresh(atom);
  const problem = (message: string) => (
    <Banner.Root valence='error'>
      <Banner.Title>{t('dashboard.error.title')}</Banner.Title>
      <Banner.Body asChild>
        <Layout.Flex column align='start' gap='sm'>
          <span>{message}</span>
          <Button.Root
            icon='ph--arrow-clockwise--regular'
            spin={result.waiting}
            disabled={result.waiting}
            label={t('dashboard.retry.label')}
            onClick={refresh}
          />
        </Layout.Flex>
      </Banner.Body>
    </Banner.Root>
  );
  return AsyncResult.matchWithError(result, {
    onInitial: () => (
      <Layout.Flex column gap='sm' classNames='p-4' role='status' aria-label={t('dashboard.loading.label')}>
        <Status.Skeleton />
        <Status.Skeleton />
        <Status.Skeleton />
      </Layout.Flex>
    ),
    onError: (error) => problem(QaService.describeFailure(error)),
    onDefect: (defect) => problem(String(defect)),
    onSuccess: ({ value }) =>
      value.runs.length === 0 ? (
        <Status.Empty icon='ph--check-square-offset--regular'>{t('dashboard.empty.message')}</Status.Empty>
      ) : (
        <CommitsProvider client={client} runs={value.runs}>
          <Loaded client={client} design={design} matrix={value} />
        </CommitsProvider>
      ),
  });
};

QaDashboard.displayName = 'QaDashboard';
