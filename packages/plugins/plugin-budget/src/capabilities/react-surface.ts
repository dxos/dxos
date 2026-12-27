//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Agent from '@dxos/compute/Agent';
import { Task } from '@dxos/types';

import { PromptBudget, TaskBudget, ToolCallCost, ToolRunCost } from '#containers';

/** The budget's UX aspects, each filling a slot its host renders without knowing budgets exist. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'promptAspect.budget',
        filter: AppSurface.object(AppSurface.PromptAspect, Agent.Session),
        component: PromptBudget,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'itemAspect.budget',
        filter: AppSurface.object(AppSurface.ItemAspect, Task.Task),
        component: TaskBudget,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'toolCallAspect.cost',
        filter: Surface.makeFilter(AppSurface.ToolCallAspect),
        component: ToolCallCost,
        props: ({ data: { toolCallId, subject } }) => ({ toolCallId, subject }),
      }),
      Surface.create({
        id: 'toolRunAspect.cost',
        filter: Surface.makeFilter(AppSurface.ToolRunAspect),
        component: ToolRunCost,
        props: ({ data: { toolCallIds, subject } }) => ({ toolCallIds, subject }),
      }),
    ]),
  ),
);
