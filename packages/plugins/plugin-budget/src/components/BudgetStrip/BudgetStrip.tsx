//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import type * as Budget from '@dxos/compute/Budget';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Popover from '@dxos/react-ui/Popover';
import * as Status from '@dxos/react-ui/Status';
import { mx } from '@dxos/ui-theme';

import { BudgetNamespace } from '../../namespace.ts';
import { BudgetEditor } from '../BudgetEditor/index.ts';
import { formatUsd } from '../format.ts';

/** The range's colour at each level; the track's own is the theme's. */
const RANGE_TONE: Record<Budget.Level, string | undefined> = {
  unbudgeted: undefined,
  ok: undefined,
  warning: '[&_.dx-progress-range]:bg-warning-surface',
  exceeded: undefined,
};

const TEXT_TONE: Record<Budget.Level, string> = {
  unbudgeted: 'text-fg-muted',
  ok: 'text-fg-muted',
  warning: 'text-warning-text',
  exceeded: 'text-error-text',
};

export type BudgetStripProps = {
  status: Budget.Status;
  budget?: Budget.Budget;
  /** Sets the budget, or removes it with `undefined`; without it the strip is a readout. */
  onChange?: (budget: Budget.Budget | undefined) => void;
  classNames?: string;
};

/**
 * One slim line of what a conversation has spent against its budget, with a bar that turns warning near the limit and
 * error past it. Pressing it opens the budget's editor.
 */
export const BudgetStrip = ({ status, budget, onChange, classNames }: BudgetStripProps) => {
  const { t } = Hooks.useTranslation(BudgetNamespace.key);
  const [open, setOpen] = useState(false);
  const { level, spentUsd, limitUsd, ratio } = status;
  const label =
    limitUsd === undefined
      ? spentUsd > 0
        ? t('budget-unset-spent.label', { spent: formatUsd(spentUsd) })
        : t('budget-unset.label')
      : t('budget-spent.label', { spent: formatUsd(spentUsd), limit: formatUsd(limitUsd) });
  const notice =
    level === 'exceeded'
      ? t('budget-exceeded.message')
      : level === 'warning'
        ? t('budget-warning.message')
        : limitUsd === undefined && onChange
          ? t('budget-set.button')
          : undefined;

  const strip = (
    <Button.Root
      variant='ghost'
      disabled={!onChange}
      classNames={mx('w-full justify-start gap-2 px-2 text-xs font-normal tabular-nums', TEXT_TONE[level], classNames)}
      data-testid='budget.strip'
      data-level={level}
    >
      <Icon.Icon icon='ph--wallet--regular' size='sm' />
      <span className='shrink-0'>{label}</span>
      {limitUsd !== undefined ? (
        <Status.Progress
          value={Math.min(1, ratio ?? 0)}
          error={level === 'exceeded'}
          label={t('budget.label')}
          classNames={mx('grow', RANGE_TONE[level])}
        />
      ) : (
        <span className='grow' />
      )}
      {notice && <span className='shrink-0'>{notice}</span>}
    </Button.Root>
  );

  if (!onChange) {
    return strip;
  }

  return (
    <Popover.Root open={open} onOpenChange={({ open }) => setOpen(open)}>
      <Popover.Trigger asChild>{strip}</Popover.Trigger>
      <Popover.Content>
        <BudgetEditor
          budget={budget}
          onSave={(next) => {
            onChange(next);
            setOpen(false);
          }}
          onRemove={() => {
            onChange(undefined);
            setOpen(false);
          }}
        />
      </Popover.Content>
    </Popover.Root>
  );
};
