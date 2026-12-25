//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type Measure, type NodeCell, type ResultNode, formatValue, infoOf, valueOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { type Heat, heatOf } from './heat.ts';

/** Worse is stronger than better at every step, so a regression is what the eye finds first. */
const HEAT: Record<Heat, string> = {
  [-3]: 'bg-red-bg/50 text-fg font-medium',
  [-2]: 'bg-red-bg/30 text-fg',
  [-1]: 'bg-red-bg/15 text-fg',
  0: 'text-fg-muted',
  1: 'bg-green-bg/10 text-fg-muted',
  2: 'bg-green-bg/18 text-fg-muted',
  3: 'bg-green-bg/26 text-fg-muted',
};

const FAILED = HEAT[-2];
const FLAKY = 'bg-orange-bg/20 text-fg';

export const heatClasses = (heat: Heat): string => HEAT[heat];

/** A group says how many of its tests are in the state it shows. */
const troubleCount = ({ status, counts }: NodeCell): number | undefined =>
  counts && (status === 'failed' || status === 'flaky') ? counts[status] : undefined;

type CellContentProps = {
  cell: NodeCell | null;
  measure: Measure;
  typical?: number;
  metrics: Parameters<typeof infoOf>[1];
  /** Off where the row has a status column that says so already. */
  showSkipped?: boolean;
};

const StatusContent = ({ cell }: { cell: NodeCell }) => {
  const count = troubleCount(cell);
  return (
    <span
      className={mx(
        'flex h-full items-center justify-center gap-px rounded-xs tabular-nums',
        cell.status === 'failed' && FAILED,
        cell.status === 'flaky' && FLAKY,
        // Most cells pass, and at full strength their marks hide the ones that did not.
        cell.status === 'passed' && 'opacity-45',
      )}
    >
      <StatusMark status={cell.status} size='xs' />
      {count !== undefined && <span>{count}</span>}
    </span>
  );
};

/** One result: a mark, or a number tinted by how far it is from what its row usually shows. */
export const CellContent = ({ cell, measure, typical, metrics, showSkipped }: CellContentProps) => {
  if (!cell) {
    return null;
  }
  if (measure === 'status') {
    return <StatusContent cell={cell} />;
  }
  const value = valueOf(cell, measure);
  const info = infoOf(measure, metrics);
  if (value === undefined) {
    return showSkipped && cell.status === 'skipped' ? (
      <span className='flex h-full items-center justify-end px-1.5'>
        <StatusMark status='skipped' size='xs' />
      </span>
    ) : null;
  }
  return (
    <span
      className={mx(
        'flex h-full items-center justify-end gap-0.5 rounded-xs px-1.5 tabular-nums',
        heatClasses(heatOf(value, typical, info)),
      )}
    >
      {/* A group is as bad as its worst test, and that a test in it was flaky is not news in every cell. */}
      {cell.status !== 'passed' && !(cell.counts && cell.status === 'flaky') && (
        <StatusMark status={cell.status} size='xs' />
      )}
      {formatValue(value, info)}
    </span>
  );
};

export type ScoreBarProps = { cell: NodeCell | null; typical?: number };

/** The score to scale, with a tick at what the row usually scores. */
export const ScoreBar = ({ cell, typical }: ScoreBarProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const score = valueOf(cell, 'score');
  if (!cell || score === undefined) {
    return cell ? (
      <span className='flex h-full w-8 items-center justify-end'>
        <StatusMark status={cell.status} size='xs' />
      </span>
    ) : null;
  }
  const heat = heatOf(score, typical, infoOf('score', {}));
  return (
    <span className='flex h-full items-center gap-2 ps-3 tabular-nums'>
      <span className='flex w-4 shrink-0 justify-center'>
        <StatusMark status={cell.status} size='xs' />
      </span>
      <span className={mx('w-8 shrink-0 text-end', heat < 0 ? 'font-medium text-fg' : 'text-fg-muted')}>
        {formatValue(score, infoOf('score', {}))}
      </span>
      <span className='relative h-2 grow rounded-xs bg-group-surface'>
        <span
          className={mx(
            'absolute inset-y-0 start-0 rounded-xs',
            heat < 0 ? 'bg-red-bg/80' : heat > 0 ? 'bg-green-bg/80' : 'bg-fg-subtle/60',
          )}
          style={{ width: `${score * 100}%` }}
        />
        {typical !== undefined && heat !== 0 && (
          <span
            role='img'
            aria-label={`${t('results-grid.typical.label')}: ${typical.toFixed(2)}`}
            className='absolute -inset-y-0.5 w-0.5 -translate-x-1/2 bg-fg'
            style={{ insetInlineStart: `${typical * 100}%` }}
          />
        )}
      </span>
    </span>
  );
};

/** Whether anything under a node went wrong in the current run, for a node whose children may be out of sight. */
export const TroubleBadge = ({ node, runIndex }: { node: ResultNode; runIndex: number }) => {
  const { t } = useTranslation(QaNamespace.key);
  const counts = node.cells[runIndex]?.counts;
  return (['failed', 'flaky'] as const).map((status) => {
    const count = counts?.[status] ?? 0;
    return count === 0 ? null : (
      <span
        key={status}
        title={t(`results-grid.${status}-inside.label`, { count })}
        className={mx(
          'flex h-5 shrink-0 items-center gap-0.5 rounded-xs px-1 tabular-nums',
          status === 'failed' ? FAILED : FLAKY,
        )}
      >
        <StatusMark status={status} size='xs' />
        {count}
      </span>
    );
  });
};
