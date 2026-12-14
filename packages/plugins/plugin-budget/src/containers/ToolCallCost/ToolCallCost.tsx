//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { CostBadge } from '#components';

import { useToolCallCost } from '../../hooks/index.ts';

export type ToolCallCostProps = AppSurface.ToolCallAspectData;

/** What a tool call spent, in the call row's aspect slot. */
export const ToolCallCost = ({ toolCallId, subject }: ToolCallCostProps) => (
  <CostBadge lines={useToolCallCost([toolCallId], subject)} />
);
