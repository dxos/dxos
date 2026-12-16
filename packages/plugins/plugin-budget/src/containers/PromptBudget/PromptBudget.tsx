//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { BudgetStrip } from '#components';

import { useBudget } from '../../hooks/index.ts';

export type PromptBudgetProps = AppSurface.AspectData;

/** The conversation's budget strip, in the prompt's aspect slot. */
export const PromptBudget = ({ subject }: PromptBudgetProps) => {
  const { budget, status, onChange } = useBudget(subject);
  return <BudgetStrip status={status} budget={budget} onChange={onChange} />;
};
