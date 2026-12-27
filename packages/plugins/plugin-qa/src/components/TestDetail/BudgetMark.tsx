//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaNamespace } from '../../namespace.ts';
import { type BudgetState } from './budget.ts';

/** A shape per state as well as a color. */
const PRESENTATION: Record<BudgetState, { icon: string; classNames: string }> = {
  pass: { icon: 'ph--check-circle--regular', classNames: 'text-green-text' },
  warn: { icon: 'ph--warning--fill', classNames: 'text-amber-text' },
  fail: { icon: 'ph--x-circle--fill', classNames: 'text-red-text' },
};

export type BudgetMarkProps = { state: BudgetState };

export const BudgetMark = ({ state }: BudgetMarkProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { icon, classNames } = PRESENTATION[state];
  return (
    <span role='img' aria-label={t(`detail.budget.${state}.label`)} data-state={state} className={classNames}>
      <Icon.Icon icon={icon} size='sm' />
    </span>
  );
};

BudgetMark.displayName = 'BudgetMark';
