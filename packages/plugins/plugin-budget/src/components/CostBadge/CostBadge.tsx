//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as Budget from '@dxos/compute/Budget';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { mx } from '@dxos/ui-theme';

import { BudgetNamespace } from '../../namespace.ts';
import { formatUsd } from '../format.ts';

export type CostBadgeProps = {
  lines: readonly Budget.Line[];
  classNames?: string;
};

/**
 * What a tool call spent, with its per-service lines on hover. A free call shows nothing: most calls are free, and a
 * `$0` on each would bury the ones that cost.
 */
export const CostBadge = ({ lines, classNames }: CostBadgeProps) => {
  const total = sumLines(lines);
  if (total <= 0) {
    return null;
  }

  return (
    <Tooltip.Trigger asChild content={<CostBreakdown lines={lines} />}>
      <span
        // Inherits the row title's size and colour so the cost reads as part of the title line, as the run's other suffixes do.
        className={mx('shrink-0 inline-flex gap-2 tabular-nums', classNames)}
        data-testid='budget.cost-badge'
        // A hover target inside a row's trigger: focusable for the tooltip, but not a second button.
        tabIndex={-1}
      >
        {/* Spaced by the same gap as the row puts before it, so the dot sits centred between title and cost. */}
        <span aria-hidden>·</span>
        <span data-testid='budget.cost-badge.amount'>{formatUsd(total)}</span>
      </span>
    </Tooltip.Trigger>
  );
};

export type CostBreakdownProps = {
  lines: readonly Budget.Line[];
};

/** One line per service method — service, method, calls, cost — and the total under them. */
export const CostBreakdown = ({ lines }: CostBreakdownProps) => {
  const { t } = Hooks.useTranslation(BudgetNamespace.key);
  // The tooltip sits on the inverted surface, so the lines take its foreground rather than the page's tokens.
  return (
    <Layout.Grid cols={['auto', 'auto', 'auto', 'auto']} gap='sm' classNames='text-xs tabular-nums'>
      {lines.map((line) => (
        <Layout.Grid key={`${line.service}/${line.method}`} cols='subgrid' classNames='col-span-4'>
          <span>{line.service}</span>
          <span className='opacity-70'>{line.method}</span>
          <span className='opacity-70 text-end'>{t('cost-calls.label', { count: line.calls })}</span>
          <span className='text-end'>{formatUsd(line.costUsd)}</span>
        </Layout.Grid>
      ))}
      <Layout.Grid cols='subgrid' classNames='col-span-4 border-t border-inverse-fg/30 pt-1'>
        <span className='col-span-3 opacity-70'>{t('cost-total.label')}</span>
        <span className='text-end'>{formatUsd(sumLines(lines))}</span>
      </Layout.Grid>
    </Layout.Grid>
  );
};

const sumLines = (lines: readonly Budget.Line[]): number => lines.reduce((sum, line) => sum + line.costUsd, 0);
