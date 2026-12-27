//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { CostBadge } from '#components';

import { useToolCallCost } from '../../hooks/index.ts';

export type ToolRunCostProps = AppSurface.ToolRunAspectData;

/** What a run of tool calls spent together, in the run header's aspect slot. */
export const ToolRunCost = ({ toolCallIds, subject }: ToolRunCostProps) => (
  <CostBadge lines={useToolCallCost(toolCallIds, subject)} />
);
