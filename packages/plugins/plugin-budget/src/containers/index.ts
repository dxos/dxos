//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

import { type PromptBudgetProps } from './PromptBudget/PromptBudget.tsx';
import { type TaskBudgetProps } from './TaskBudget/TaskBudget.tsx';
import { type ToolCallCostProps } from './ToolCallCost/ToolCallCost.tsx';
import { type ToolRunCostProps } from './ToolRunCost/ToolRunCost.tsx';

export const PromptBudget: ComponentType<PromptBudgetProps> = lazy(() => import('./PromptBudget/index.ts'));
export const TaskBudget: ComponentType<TaskBudgetProps> = lazy(() => import('./TaskBudget/index.ts'));
export const ToolCallCost: ComponentType<ToolCallCostProps> = lazy(() => import('./ToolCallCost/index.ts'));
export const ToolRunCost: ComponentType<ToolRunCostProps> = lazy(() => import('./ToolRunCost/index.ts'));
