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

const TONE: Record<Budget.Level, string> = {
  unbudgeted: 'text-fg-muted',
  ok: 'text-fg-muted',
  warning: 'text-warning-text [&_.dx-progress-range]:bg-warning-surface',
  exceeded: 'text-error-text',
};

export type BudgetChipProps = {
  status: Budget.Status;
  budget?: Budget.Budget;
  onChange?: (budget: Budget.Budget | undefined) => void;
};

/**
 * A task's spend against its budget, small enough for a row's second line. A task with neither a budget nor spend
 * shows nothing, so rows without one keep their single line.
 */
export const BudgetChip = ({ status, budget, onChange }: BudgetChipProps) => {
  const { t } = Hooks.useTranslation(BudgetNamespace.key);
  const [open, setOpen] = useState(false);
  const { level, spentUsd, limitUsd, ratio } = status;
  if (limitUsd === undefined && spentUsd <= 0) {
    return null;
  }

  const chip = (
    <Button.Root
      variant='ghost'
      disabled={!onChange}
      classNames={mx('self-start h-auto min-h-0 gap-1 px-1 py-0 text-xs font-normal tabular-nums', TONE[level])}
      aria-label={t('budget.label')}
      data-testid='budget.chip'
      data-level={level}
    >
      <Icon.Icon icon='ph--wallet--regular' size='xs' />
      <span>{limitUsd === undefined ? formatUsd(spentUsd) : `${formatUsd(spentUsd)} / ${formatUsd(limitUsd)}`}</span>
      {limitUsd !== undefined && (
        <Status.Progress value={Math.min(1, ratio ?? 0)} error={level === 'exceeded'} classNames='w-10' />
      )}
    </Button.Root>
  );

  if (!onChange) {
    return chip;
  }

  return (
    <Popover.Root open={open} onOpenChange={({ open }) => setOpen(open)}>
      <Popover.Trigger asChild>{chip}</Popover.Trigger>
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
