//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Matrix } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { RunColumns, shortCommit } from './RunColumns.tsx';
import { type RunTotals } from './triage.ts';

const COUNTED = ['failed', 'flaky', 'passed', 'skipped'] as const;

/** The height of the troubled bars' panel, in px. */
const TROUBLE_HEIGHT = 32;

/** The height of the passed bars' panel, in px. */
const PASSED_HEIGHT = 12;

const signed = (value: number) => (value > 0 ? `+${value}` : `−${Math.abs(value)}`);

export type RunHeaderProps = Util.ThemedClassName<{
  matrix: Matrix;
  totals: readonly RunTotals[];
  /** Per run, against the previous result of each test in it; absent when no test has one. */
  changes: readonly (RunTotals | undefined)[];
  /** The run whose counts are shown. */
  shown: number;
  /** Absent when the latest is shown because nothing was chosen. */
  selected?: number;
  onSelect: (index: number | undefined) => void;
}>;

/** The run in words and numbers, beside a bar per run to choose another. */
export const RunHeader = ({
  classNames,
  matrix: { runs, readAt },
  totals,
  changes,
  shown,
  selected,
  onSelect,
}: RunHeaderProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { run, source } = runs[shown];
  const counts = totals[shown];
  const change = changes[shown];
  const maxTrouble = Math.max(1, ...totals.map(({ failed, flaky }) => failed + flaky));
  const maxPassed = Math.max(1, ...totals.map(({ passed }) => passed));
  const troubleHeight = (count: number) => ({ height: `${(count / maxTrouble) * TROUBLE_HEIGHT}px` });

  return (
    // The lines' tracks, so that a run stands in one column from here to the last line.
    <div
      className={mx('grid gap-y-3 px-3 pt-2 pb-3 @3xl:grid-cols-(--wall-columns) @3xl:items-end @3xl:px-0', classNames)}
    >
      <Layout.Flex column gap='xs' classNames='min-w-0 @3xl:col-span-full @3xl:ps-2 @5xl:col-span-2 @5xl:pe-4'>
        <Layout.Flex align='center' gap='sm' classNames='h-6 text-sm text-fg-muted'>
          <span className='whitespace-nowrap font-semibold text-fg'>
            {selected === undefined ? t('wall-latest-run.label') : t('wall-selected-run.label')}
          </span>
          <span className='font-mono text-xs'>{shortCommit(source.commit)}</span>
          {source.branch && (
            <Layout.Flex align='center' gap='xs' classNames='min-w-0'>
              <Icon.Icon icon='ph--git-branch--regular' size='sm' />
              <span className='truncate'>{source.branch}</span>
            </Layout.Flex>
          )}
          <Typography.Timestamp
            date={run.startedAt}
            now={new Date(readAt)}
            variant='relative'
            classNames='whitespace-nowrap'
          />
          {selected !== undefined && (
            <Button.Root
              variant='ghost'
              size='sm'
              icon='ph--skip-forward--regular'
              iconOnly
              label={t('wall-to-latest.label')}
              onClick={() => onSelect(undefined)}
            />
          )}
        </Layout.Flex>
        <RunCommit source={source} classNames='max-w-full truncate whitespace-nowrap text-xs text-fg-muted' />
        <Layout.Flex align='center' gap='lg' classNames='flex-wrap gap-y-0'>
          {COUNTED.filter((status) => status !== 'skipped' || counts[status] > 0 || change?.skipped).map((status) => (
            <Layout.Flex
              key={status}
              align='center'
              gap='xs'
              classNames={mx('whitespace-nowrap', counts[status] === 0 && 'text-fg-muted')}
            >
              <StatusMark status={status} />
              <span className='text-xl font-semibold'>{counts[status]}</span>
              <span className='text-sm text-fg-muted'>{t(`wall-${status}.label`)}</span>
              {change && change[status] !== 0 && <span className='text-sm tabular-nums'>{signed(change[status])}</span>}
            </Layout.Flex>
          ))}
        </Layout.Flex>
        {change && (
          <span className='text-xs text-fg-muted'>
            {COUNTED.some((status) => change[status] !== 0) ? t('wall-run-changes.label') : t('wall-run-same.label')}
          </span>
        )}
      </Layout.Flex>
      <RunColumns
        runs={runs}
        label={t('wall-run-bars.label')}
        describe={(index) => t('wall-run-counts.label', totals[index])}
        selected={selected}
        marked
        // Its own row until the text has room beside it, but always in the column of the lines' runs.
        classNames='@3xl:col-start-3'
        onSelect={onSelect}
      >
        {(index) => {
          const { failed, flaky, passed } = totals[index];
          return (
            <span className='flex w-full flex-col gap-0.5'>
              <span className='flex flex-col justify-end gap-0.5' style={{ height: `${TROUBLE_HEIGHT}px` }}>
                {flaky > 0 && <span className='min-h-0.5 rounded-xs bg-amber-bg' style={troubleHeight(flaky)} />}
                {failed > 0 && <span className='min-h-0.5 rounded-xs bg-red-bg' style={troubleHeight(failed)} />}
              </span>
              {/* A scale of its own: beside hundreds that passed, one failure would be a hairline. */}
              <span className='flex flex-col' style={{ height: `${PASSED_HEIGHT}px` }}>
                <span
                  className='rounded-xs bg-emerald-bg/60'
                  style={{ height: `${(passed / maxPassed) * PASSED_HEIGHT}px` }}
                />
              </span>
            </span>
          );
        }}
      </RunColumns>
    </div>
  );
};

RunHeader.displayName = 'RunHeader';
