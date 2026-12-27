//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { type CommitHistory, type Suspects } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type TestedRun, type TimelineCommit, timelineOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitText } from '../Commits/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { type Turned } from './change.ts';
import { formatDay } from './detail.ts';

/** The rail is the line of history, thick and colored where the change is. */
const Rail = ({ suspect, turned }: { suspect: boolean; turned?: Turned }) => (
  <span
    aria-hidden
    className={mx(
      'absolute top-0 h-full start-2.5 -translate-x-1/2',
      suspect ? (turned === 'better' ? 'w-1 bg-green-bg' : 'w-1 bg-red-bg') : 'w-px bg-separator',
    )}
  />
);

/** Rows touch and have square corners, so that the rail runs through them. */
const ROW = 'relative rounded-none py-1 text-sm';

const COLUMNS = '1.25rem minmax(0, 1fr) auto';

type Item = { value: string; label: string };

type RowProps = { item: Item; turned?: Turned; selectedRunId?: string; onSelectRun: (runId: string) => void };

const CommitRow = ({ item, commit, runs, suspect, turned, selectedRunId, onSelectRun }: RowProps & TimelineCommit) => {
  const { t } = useTranslation(QaNamespace.key);
  const [latest] = runs;
  return (
    <Listbox.Item
      item={item}
      classNames={[ROW, suspect && (turned === 'better' ? 'bg-green-bg/10' : 'bg-red-bg/10')]}
      data-suspect={suspect}
    >
      <span className='relative z-1 flex justify-center p-0'>
        {latest ? (
          <span className='rounded-full bg-base-surface p-0.5'>
            <StatusMark status={latest.status} />
          </span>
        ) : (
          <span className='size-1.5 rounded-full bg-fg-subtle' />
        )}
      </span>
      <Rail suspect={suspect} turned={turned} />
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
    </Listbox.Item>
  );
};

const STATUSES = ['failed', 'flaky', 'passed', 'skipped'] as const;

type FoldProps = Pick<RowProps, 'item' | 'turned'> & {
  suspect: boolean;
  commits: readonly TimelineCommit[];
  onOpen: () => void;
};

const Fold = ({ item, suspect, commits, turned, onOpen }: FoldProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const runs = commits.flatMap(({ runs }) => runs);
  return (
    <Listbox.Item item={item} classNames={ROW}>
      <span />
      <Rail suspect={suspect} turned={turned} />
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
    </Listbox.Item>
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
    () =>
      timelineOf({ history, runs, selectedRunId, suspects }).flatMap((row) =>
        row.type === 'fold' && row.commits.some(({ commit }) => open.has(commit.hash))
          ? row.commits.map((commit) => ({ type: 'commit' as const, ...commit }))
          : [row],
      ),
    [history, runs, selectedRunId, suspects, open],
  );
  const items = rows.map((row): Item => {
    const { hash, title } = (row.type === 'fold' ? row.commits[0] : row).commit;
    return { value: hash, label: title };
  });
  return (
    <>
      {suspects && turned && (
        <p className='text-sm'>
          {suspects.type === 'commits'
            ? t(`detail.${turned}-with.message`, { count: suspects.commits.length })
            : t(`detail.suspects-${suspects.type}.message`)}
        </p>
      )}
      <Layout.Container gutter='none'>
        <Listbox.Root items={items} selectionMode='none' columns={COLUMNS}>
          <Listbox.Content
            aria-label={t('detail.commits.title')}
            classNames='gap-x-trim-sm'
            data-testid='qa.detail.commits'
          >
            {rows.map((row, index) =>
              row.type === 'commit' ? (
                <CommitRow
                  key={items[index].value}
                  item={items[index]}
                  {...row}
                  turned={turned}
                  selectedRunId={selectedRunId}
                  onSelectRun={onSelectRun}
                />
              ) : (
                <Fold
                  key={items[index].value}
                  item={items[index]}
                  suspect={row.suspect}
                  commits={row.commits}
                  turned={turned}
                  onOpen={() => setOpen((open) => new Set([...open, ...row.commits.map(({ commit }) => commit.hash)]))}
                />
              ),
            )}
          </Listbox.Content>
        </Listbox.Root>
      </Layout.Container>
    </>
  );
};

CommitTimeline.displayName = 'CommitTimeline';
