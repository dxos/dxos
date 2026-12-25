//
// Copyright 2026 DXOS.org
//

import { useAtomRefresh, useAtomValue } from '@effect/atom-react';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import React, { useMemo } from 'react';

import type * as Service from '@dxos/compute/Service';
import { type History, QaService } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Selection, parentsLabel } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { DetailFrame } from './DetailFrame.tsx';
import { Notice } from './Notice.tsx';
import { makeQueries } from './queries.ts';
import { TestDetail } from './TestDetail.tsx';

type Queries = ReturnType<typeof makeQueries>;

type SelectionProps = {
  selection: Selection;
  onSelectionChange: (selection: Selection | undefined) => void;
};

const errorOf = <A,>(result: AsyncResult.AsyncResult<A, Service.Failure>): string | undefined =>
  Option.getOrUndefined(Option.map(AsyncResult.error(result), QaService.describeFailure));

type LoadedProps = SelectionProps & { queries: Queries; history: History; runId: string };

const Loaded = ({ queries, history, runId, selection, onSelectionChange }: LoadedProps) => {
  const runAtom = queries.run(runId);
  const run = useAtomValue(runAtom);
  const refresh = useAtomRefresh(runAtom);
  return (
    <TestDetail
      history={history}
      detail={Option.getOrUndefined(AsyncResult.value(run)) ?? undefined}
      runId={runId}
      stage={selection.stage}
      loading={AsyncResult.isInitial(run) || run.waiting}
      error={errorOf(run)}
      onRetry={refresh}
      onSelectRun={(runId) => onSelectionChange({ ...selection, runId })}
      onSelectStage={(stage) => {
        const { stage: _, ...rest } = selection;
        onSelectionChange(stage === undefined ? rest : { ...rest, stage });
      }}
    />
  );
};

type RunStepsProps = { entries: History['entries']; runId?: string; onSelectRun: (runId: string) => void };

const RunSteps = ({ entries, runId, onSelectRun }: RunStepsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const position = entries.findIndex(({ run }) => run.run.id === runId);
  const older = position < 0 ? undefined : entries[position + 1];
  const newer = position < 0 ? undefined : entries[position - 1];
  return (
    <>
      <Button.Root
        iconOnly
        variant='ghost'
        icon='ph--caret-left--regular'
        label={t('detail.older-run.label')}
        disabled={!older}
        onClick={() => older && onSelectRun(older.run.run.id)}
      />
      <Button.Root
        iconOnly
        variant='ghost'
        icon='ph--caret-right--regular'
        label={t('detail.newer-run.label')}
        disabled={!newer}
        onClick={() => newer && onSelectRun(newer.run.run.id)}
      />
    </>
  );
};

export type TestDetailPanelProps = SelectionProps & { client: QaService.Reader };

/** Reads the selected test's history and run from the service, and shows them. */
export const TestDetailPanel = ({ client, selection, onSelectionChange }: TestDetailPanelProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const queries = useMemo(() => makeQueries(client), [client]);
  const historyAtom = queries.history(selection.testId);
  const result = useAtomValue(historyAtom);
  const refresh = useAtomRefresh(historyAtom);
  // Null once read, for a test the service has never seen.
  const history = Option.getOrUndefined(AsyncResult.value(result));
  const runId = selection.runId ?? history?.entries.at(0)?.run.run.id;
  const selectRun = (runId: string) => onSelectionChange({ ...selection, runId });

  // One frame throughout, so that what has the focus in it survives the history's arrival.
  return (
    <CommitsProvider client={client} runs={history?.entries.map(({ run }) => run) ?? []}>
      <DetailFrame
        key={selection.testId}
        heading={history ? parentsLabel(history.path) : undefined}
        actions={<RunSteps entries={history?.entries ?? []} runId={runId} onSelectRun={selectRun} />}
        onClose={() => onSelectionChange(undefined)}
      >
        {history && runId !== undefined ? (
          <Loaded
            queries={queries}
            history={history}
            runId={runId}
            selection={selection}
            onSelectionChange={onSelectionChange}
          />
        ) : history !== undefined ? (
          <Status.Empty icon='ph--chart-line--regular'>{t('detail.empty.message')}</Status.Empty>
        ) : AsyncResult.isFailure(result) ? (
          <Notice alert tone='error' title={t('detail.error.title')}>
            <span className='text-fg-muted'>{errorOf(result)}</span>
            <Layout.Flex>
              <Button.Root
                size='sm'
                icon='ph--arrow-clockwise--regular'
                spin={result.waiting}
                disabled={result.waiting}
                label={t('detail.retry.label')}
                onClick={refresh}
              />
            </Layout.Flex>
          </Notice>
        ) : (
          <Layout.Flex column gap='lg' role='status' aria-label={t('detail.loading.label')}>
            <Status.Skeleton classNames='w-2/3' />
            <Status.Skeleton variant='text' classNames='w-1/3' />
            <Status.Skeleton classNames='h-36' />
            <Status.Skeleton classNames='h-48' />
          </Layout.Flex>
        )}
      </DetailFrame>
    </CommitsProvider>
  );
};

TestDetailPanel.displayName = 'TestDetailPanel';
