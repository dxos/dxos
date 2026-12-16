//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { BudgetChip } from '#components';

import { useBudget } from '../../hooks/index.ts';

export type TaskBudgetProps = AppSurface.AspectData;

/** A row's budget chip, in the row's aspect slot. */
export const TaskBudget = ({ subject }: TaskBudgetProps) => {
  const { budget, status, onChange } = useBudget(subject);
  return <BudgetChip status={status} budget={budget} onChange={onChange} />;
};
