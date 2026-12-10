//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { BudgetNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [BudgetNamespace.key]: {
        'plugin.name': 'Budgets',
        'cost.label': 'Cost',
        'cost-total.label': 'Total',
        'cost-calls.label': '×{{count}}',
        'budget.label': 'Budget',
        'budget-spent.label': '{{spent}} of {{limit}}',
        'budget-unset.label': 'No budget',
        'budget-unset-spent.label': '{{spent}} spent',
        'budget-set.button': 'Set budget',
        'budget-edit.title': 'Budget',
        'budget-limit.label': 'Limit (USD)',
        'budget-policy.label': 'At the limit',
        'budget-policy-warn.label': 'Warn and continue',
        'budget-policy-ask.label': 'Ask before spending more',
        'budget-policy-block.label': 'Stop paid calls',
        'budget-save.button': 'Save',
        'budget-remove.button': 'Remove',
        'budget-warning.message': 'Nearly spent',
        'budget-exceeded.message': 'Over budget',
      },
    },
  },
] as const satisfies Theme.Resource[];
