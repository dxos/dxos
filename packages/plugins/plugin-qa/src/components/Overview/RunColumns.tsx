//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, type SyntheticEvent, useState } from 'react';

import { type Matrix } from '@dxos/qa';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { mx } from '@dxos/ui-theme';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';

/** Short enough to feel like pointing at the mark, long enough not to flash while crossing the tile. */
const OPEN_DELAY = 200;

/** A few runs would otherwise stretch into long bars that read as progress. */
export const stripStyle = (runs: number) => ({ maxWidth: `${runs}rem` });

/** A commit the way people quote it. */
export const shortCommit = (commit: string) => commit.slice(0, 7);

const formatDate = (startedAt: string) =>
  new Date(startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export type RunColumnsProps = {
  runs: Matrix['runs'];
  label: string;
  /** What a run's column says, for its name and its tooltip. */
  describe: (index: number) => string;
  /** The run to mark; none when the latest is shown because nothing was chosen. */
  selected?: number;
  /** Outlines the marked run, where this strip is what was selected. */
  marked?: boolean;
  onSelect: (index: number) => void;
  classNames?: string;
  children: (index: number) => ReactNode;
};

/** One button per run, oldest first; the marks inside are the caller's. */
export const RunColumns = ({
  runs,
  label,
  describe,
  selected,
  marked,
  onSelect,
  classNames,
  children,
}: RunColumnsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [hovered, setHovered] = useState<number>();
  const nameOf = (index: number) =>
    t('overview.run.label', {
      commit: shortCommit(runs[index].source.commit),
      date: formatDate(runs[index].run.startedAt),
    });
  const handleHover = ({ target }: SyntheticEvent) => {
    const column = target instanceof Element ? target.closest<HTMLElement>('[data-run]') : null;
    if (column) {
      setHovered(Number(column.dataset.run));
    }
  };

  return (
    // One tooltip for the strip, since a machine per mark is hundreds on a long list.
    <Tooltip.Root openDelay={OPEN_DELAY} positioning={{ placement: 'top' }}>
      <Tooltip.Trigger asChild onPointerOver={handleHover}>
        <div
          role='group'
          aria-label={label}
          className={mx('flex w-full min-w-0 items-stretch', classNames)}
          // On the strip and not the columns, so that the tooltip is centered over the runs.
          style={stripStyle(runs.length)}
        >
          {runs.map(({ run }, index) => (
            <button
              key={run.id}
              type='button'
              data-run={index}
              aria-label={`${nameOf(index)}: ${describe(index)}`}
              aria-pressed={index === selected}
              className={mx(
                'flex min-w-0 flex-1 px-px hover:bg-hover-surface focus-visible:outline-2 focus-visible:outline-focus-ring',
                index === selected && 'bg-current-surface-hover',
                index === selected && marked && 'rounded-xs outline-2 -outline-offset-2 outline-focus',
              )}
              onClick={() => onSelect(index)}
            >
              {children(index)}
            </button>
          ))}
        </div>
      </Tooltip.Trigger>
      {/* No arrow: the strip is the anchor, so it would point at a run other than the one named. */}
      <Tooltip.Content arrow={false}>
        {hovered !== undefined && hovered < runs.length && (
          <span className='flex flex-col'>
            <span className='font-semibold'>{describe(hovered)}</span>
            <span>{nameOf(hovered)}</span>
            <RunCommit source={runs[hovered].source} />
          </span>
        )}
      </Tooltip.Content>
    </Tooltip.Root>
  );
};

RunColumns.displayName = 'RunColumns';
