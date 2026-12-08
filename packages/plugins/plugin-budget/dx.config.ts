//
// Copyright 2026 DXOS.org
//

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { trim } from '@dxos/util';

import { BudgetCapabilities } from '#types';

import { BudgetNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: BudgetNamespace.key,
    name: 'Budgets',
    author: 'DXOS',
    description: trim`
      Budgets and service costs as an aspect of any object.
      Shows what each tool call spent, a budget strip by the assistant's prompt, and a budget on each task,
      without the assistant, the task list or their types knowing budgets exist.
    `,
    icon: { key: 'ph--wallet--regular', hue: 'green' },
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-budget',
    spec: 'PLUGIN.mdl',
    tags: ['labs'],
  },
  modules: [
    Capability.lazyModule(
      'BudgetCostLedger',
      { provides: [BudgetCapabilities.CostLedger] },
      () => import('./src/capabilities/cost-ledger.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.surface(() => import('./src/capabilities/react-surface.ts', { with: { type: 'module-url' } }), {
      roles: [AppSurface.PromptAspect, AppSurface.ItemAspect, AppSurface.ToolCallAspect, AppSurface.ToolRunAspect],
    }),
    AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
  ],
});

export const { meta, make } = config;

export default config;
