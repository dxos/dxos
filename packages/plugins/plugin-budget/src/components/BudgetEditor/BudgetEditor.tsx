//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import type * as Budget from '@dxos/compute/Budget';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Select from '@dxos/react-ui/Select';

import { BudgetNamespace } from '../../namespace.ts';

const POLICIES: readonly Budget.Policy[] = ['ask', 'warn', 'block'];

export type BudgetEditorProps = {
  budget?: Budget.Budget;
  onSave: (budget: Budget.Budget) => void;
  onRemove?: () => void;
};

/** A budget's limit and what happens at it; holds the draft until it is saved. */
export const BudgetEditor = ({ budget, onSave, onRemove }: BudgetEditorProps) => {
  const { t } = Hooks.useTranslation(BudgetNamespace.key);
  const [limit, setLimit] = useState(budget ? String(budget.limitUsd) : '');
  const [policy, setPolicy] = useState<Budget.Policy>(budget?.policy ?? 'ask');
  const limitUsd = Number.parseFloat(limit);
  const valid = Number.isFinite(limitUsd) && limitUsd >= 0;
  const items = POLICIES.map((value) => ({ value, label: t(`budget-policy-${value}.label`) }));

  return (
    <Layout.Flex column gap='md' classNames='p-2 w-64'>
      <Field.Root>
        <Field.Label>{t('budget-limit.label')}</Field.Label>
        <Input.Number
          value={limit}
          min={0}
          step={1}
          formatOptions={{ maximumFractionDigits: 2 }}
          onValueChange={(value) => setLimit(value)}
          data-testid='budget.editor.limit'
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>{t('budget-policy.label')}</Field.Label>
        <Select.Root
          items={items}
          value={[policy]}
          onValueChange={({ value }) => {
            const next = POLICIES.find((candidate) => candidate === value[0]);
            if (next) {
              setPolicy(next);
            }
          }}
        >
          <Select.Trigger aria-label={t('budget-policy.label')} />
          <Select.Content>
            {items.map((item) => (
              <Select.Item key={item.value} item={item} />
            ))}
          </Select.Content>
        </Select.Root>
      </Field.Root>
      <Layout.Flex gap='sm' justify='end'>
        {onRemove && budget && (
          <Button.Root variant='ghost' onClick={onRemove} data-testid='budget.editor.remove'>
            {t('budget-remove.button')}
          </Button.Root>
        )}
        <Button.Root
          variant='primary'
          disabled={!valid}
          onClick={() => onSave({ limitUsd, policy })}
          data-testid='budget.editor.save'
        >
          {t('budget-save.button')}
        </Button.Root>
      </Layout.Flex>
    </Layout.Flex>
  );
};
