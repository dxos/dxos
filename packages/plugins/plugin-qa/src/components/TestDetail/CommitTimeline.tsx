//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type CommitHistory, type Suspects, type TestedRun, type TimelineCommit, timelineOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitText } from '../Commits/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { formatDay } from './detail.ts';

/** What happened to the test after the suspects. */
export type Turned = 'failed' | 'worse' | 'better';

/** The rail is the line of history, thick and colored where the change is. */
const Rail = ({ suspect, turned }: { suspect: boolean; turned?: Turned }) => (
  <span
    aria-hidden
    className={mx(
      'absolute inset-y-0 start-2.5 -translate-x-1/2',
      suspect ? (turned === 'better' ? 'w-1 bg-green-bg' : 'w-1 bg-red-bg') : 'w-px bg-separator',
    )}
  />
);

const ROW = 'relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-2 py-1 pe-1';

type RowProps = { turned?: Turned; selectedRunId?: string; onSelectRun: (runId: string) => void };

const CommitRow = ({ commit, runs, suspect, turned, selectedRunId, onSelectRun }: RowProps & TimelineCommit) => {
  const { t } = useTranslation(QaNamespace.key);
  const [latest] = runs;
  return (
    <li
      className={mx(ROW, suspect && (turned === 'better' ? 'bg-green-bg/10' : 'bg-red-bg/10'))}
      data-suspect={suspect}
    >
      <Rail suspect={suspect} turned={turned} />
      <span className='relative flex justify-center'>
        {latest ? (
          <span className='rounded-full bg-base-surface p-0.5'>
            <StatusMark status={latest.status} />
          </span>
        ) : (
          <span className='size-1.5 rounded-full bg-fg-subtle' />
        )}
      </span>
      <CommitText commit={commit} repository={latest?.run.source.repository ?? ''} />
      <span className='flex flex-col items-end'>
        {runs.map(({ run, status }) => (
          <button
            key={run.run.id}
            type='button'
            aria-pressed={run.run.id === selectedRunId}
            aria-label={t('detail.commit-run.label', {
              date: formatDay(run.run.startedAt),
              status: t(`status.${status}.label`),
            })}
            className='rounded-xs px-1 text-xs whitespace-nowrap text-fg-muted hover:bg-hover-surface aria-pressed:bg-selected-surface aria-pressed:text-fg dx-focus-ring-inset'
            onClick={() => onSelectRun(run.run.id)}
          >
            {formatDay(run.run.startedAt)}
          </button>
        ))}
      </span>
    </li>
  );
};

const STATUSES = ['failed', 'flaky', 'passed', 'skipped'] as const;

type FoldProps = Pick<RowProps, 'turned'> & {
  suspect: boolean;
  commits: readonly TimelineCommit[];
  onOpen: () => void;
};

const Fold = ({ suspect, commits, turned, onOpen }: FoldProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const runs = commits.flatMap(({ runs }) => runs);
  return (
    <li className={ROW}>
      <Rail suspect={suspect} turned={turned} />
      <span />
      <button
        type='button'
        aria-expanded={false}
        className='flex items-center gap-2 rounded-xs text-start text-xs text-fg-muted hover:text-fg dx-focus-ring-inset'
        onClick={onOpen}
      >
        <span className='underline decoration-dotted underline-offset-2'>
          {t('detail.commits-folded.label', { count: commits.length })}
        </span>
        {STATUSES.map((status) => {
          const count = runs.filter((run) => run.status === status).length;
          return count === 0 ? null : (
            <span key={status} className='inline-flex items-center gap-0.5 tabular-nums'>
              <StatusMark status={status} size='xs' />
              {count}
            </span>
          );
        })}
      </button>
    </li>
  );
};

export type CommitTimelineProps = {
  history: CommitHistory;
  /** Newest first. */
  runs: readonly TestedRun[];
  selectedRunId?: string;
  /** What can have changed the test, and what happened to it. */
  suspects?: Suspects;
  turned?: Turned;
  onSelectRun: (runId: string) => void;
};

/** The commits a test ran on, newest first, with its runs on them and the ones that can have changed it marked. */
export const CommitTimeline = ({
  history,
  runs,
  selectedRunId,
  suspects,
  turned,
  onSelectRun,
}: CommitTimelineProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(
    () => timelineOf({ history, runs, selectedRunId, suspects }),
    [history, runs, selectedRunId, suspects],
  );
  const context = { turned, selectedRunId, onSelectRun };
  return (
    <>
      {suspects && turned && (
        <p className='text-sm'>
          {suspects.type === 'commits'
            ? t(`detail.${turned}-with.message`, { count: suspects.commits.length })
            : t(`detail.suspects-${suspects.type}.message`)}
        </p>
      )}
      <ol className='text-sm' data-testid='qa.detail.commits'>
        {rows.flatMap((row) => {
          if (row.type === 'commit') {
            return [<CommitRow key={row.commit.hash} {...row} {...context} />];
          }
          const id = row.commits[0].commit.hash;
          return row.commits.some(({ commit }) => open.has(commit.hash))
            ? row.commits.map((commit) => <CommitRow key={commit.commit.hash} {...commit} {...context} />)
            : [
                <Fold
                  key={id}
                  suspect={row.suspect}
                  commits={row.commits}
                  turned={turned}
                  onOpen={() => setOpen((open) => new Set([...open, ...row.commits.map(({ commit }) => commit.hash)]))}
                />,
              ];
        })}
      </ol>
    </>
  );
};

CommitTimeline.displayName = 'CommitTimeline';
