//
// Copyright 2026 DXOS.org
//

import { useAtom, useAtomRefresh, useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import React, { type ReactNode, useContext, useMemo, useState } from 'react';

import { type Matrix, QaService } from '@dxos/qa';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { DEFAULT_VIEW, type Design, type Flow, type Selection } from '#model';

import { FLOWS } from '../../model/flow-index.ts';
import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { Overview } from '../Overview/index.ts';
import { overviewLayout, savedLayout } from '../Overview/layout.ts';
import { queriesOf } from '../queries.ts';
import { Results } from '../Results/index.ts';
import { TestDetailPanel } from '../TestDetail/index.ts';
import { DashboardLoading } from './DashboardLoading.tsx';
import { Updated } from './Updated.tsx';

export type QaDashboardProps = {
  client: QaService.Reader;
  design: Design;
  /** Leads to another dashboard. */
  onOpen?: (design: Design) => void;
  /** The specs' flows; those of this repository by default. */
  flows?: readonly Flow[];
};

type LoadedProps = Required<Pick<QaDashboardProps, 'client' | 'design' | 'flows'>> &
  Pick<QaDashboardProps, 'onOpen'> & { matrix: Matrix; actions: ReactNode };

const Loaded = ({ client, design, flows, matrix, actions, onOpen }: LoadedProps) => {
  const registry = useContext(RegistryContext);
  const queries = queriesOf(client);
  const [view, setView] = useState(DEFAULT_VIEW);
  const [selection, setSelection] = useState<Selection>();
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
          <Overview
            matrix={matrix}
            flows={flows}
            layout={layout}
            onLayoutChange={({ items }) => save(items)}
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

/** The results last read, also while they are read again and after that failed. */
const lastRead = <A, E>(result: AsyncResult.AsyncResult<A, E>): AsyncResult.Success<A, E> | undefined =>
  AsyncResult.isSuccess(result)
    ? result
    : AsyncResult.isFailure(result)
      ? Option.getOrUndefined(result.previousSuccess)
      : undefined;

/** One dashboard over the service, with the selected test's detail beside it. */
export const QaDashboard = ({ client, design, onOpen, flows = FLOWS }: QaDashboardProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { matrix } = queriesOf(client);
  const result = useAtomValue(matrix);
  const refresh = useAtomRefresh(matrix);
  const problem = AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onError: (error) => QaService.describeFailure(error),
    onDefect: (defect) => String(defect),
    onSuccess: () => undefined,
  });
  const read = lastRead(result);

  if (read) {
    return read.value.runs.length === 0 ? (
      <Status.Empty icon='ph--check-square-offset--regular'>{t('dashboard.empty.message')}</Status.Empty>
    ) : (
      <CommitsProvider client={client} runs={read.value.runs}>
        <Loaded
          client={client}
          design={design}
          flows={flows}
          matrix={read.value}
          onOpen={onOpen}
          actions={<Updated at={read.timestamp} refreshing={result.waiting} problem={problem} onRefresh={refresh} />}
        />
      </CommitsProvider>
    );
  }
  return problem === undefined ? (
    <DashboardLoading />
  ) : (
    <Banner.Root valence='error'>
      <Banner.Title>{t('dashboard.error.title')}</Banner.Title>
      <Banner.Body asChild>
        <Layout.Flex column align='start' gap='sm'>
          <span>{problem}</span>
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
};

QaDashboard.displayName = 'QaDashboard';
