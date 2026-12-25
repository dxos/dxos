//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Metric } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';

import { formatValue } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { type Budget, type BudgetState } from './budget.ts';
import { BudgetMark } from './BudgetMark.tsx';
import { formatPercent } from './detail.ts';

/** The limit sits at the same place in every row, leaving room to see how far past it a value is. */
const LIMIT_AT = 0.6;

const FILL: Record<BudgetState, string> = {
  pass: 'bg-green-bg',
  warn: 'bg-amber-bg',
  fail: 'bg-red-bg',
};

const toWidth = (usage: number) => `${Math.min(1, usage * LIMIT_AT) * 100}%`;

const BudgetBar = ({ budget: { state, usage, targetUsage } }: { budget: Budget }) => (
  <span aria-hidden className='relative block h-4 min-w-0'>
    <span className='absolute inset-x-0 inset-y-1 rounded-xs bg-input-surface' />
    <span className={`absolute inset-y-1 start-0 rounded-e-xs ${FILL[state]}`} style={{ width: toWidth(usage) }} />
    {targetUsage !== undefined && (
      <span
        className='absolute inset-y-0.5 border-s border-dashed border-fg'
        style={{ insetInlineStart: toWidth(targetUsage) }}
      />
    )}
    <span className='absolute inset-y-0 w-0.5 bg-fg' style={{ insetInlineStart: toWidth(1) }} />
  </span>
);

export const BudgetLegend = () => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Layout.Flex aria-hidden gap='md' classNames='text-xs text-fg-muted'>
      <Layout.Flex align='center' gap='xs'>
        <span className='h-3 border-s border-dashed border-fg' />
        {t('detail.target.label')}
      </Layout.Flex>
      <Layout.Flex align='center' gap='xs'>
        <span className='h-3 w-0.5 bg-fg' />
        {t('detail.limit.label')}
      </Layout.Flex>
    </Layout.Flex>
  );
};

BudgetLegend.displayName = 'BudgetLegend';

export type BudgetRow = {
  name: string;
  /** Named in the row when the list spans stages. */
  stage?: string;
  metric: Metric;
  budget?: Budget;
};

const COLUMNS = '1.5rem minmax(6rem, 12rem) minmax(3rem, 1fr) 7.5rem';

export type BudgetListProps = {
  label: string;
  rows: readonly BudgetRow[];
  onSelectStage?: (stage: string) => void;
};

export const BudgetList = ({ label, rows, onSelectStage }: BudgetListProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const items = rows.map(({ name, stage, metric, budget }, index) => ({
    value: String(index),
    label: [stage, name, formatValue(metric.value, metric), t(`detail.budget.${budget?.state ?? 'none'}.label`)]
      .filter(Boolean)
      .join(', '),
  }));
  return (
    <Layout.Container gutter='none'>
      <Listbox.Root
        items={items}
        columns={COLUMNS}
        selectionMode={onSelectStage ? 'single' : 'none'}
        value={[]}
        onValueChange={([index]) => {
          const stage = rows[Number(index)]?.stage;
          if (stage !== undefined) {
            onSelectStage?.(stage);
          }
        }}
      >
        <Listbox.Content aria-label={label} classNames='gap-x-trim-sm'>
          {rows.map(({ name, stage, metric, budget }, index) => {
            const allowed = metric.limit ?? metric.target;
            return (
              <Listbox.Item key={index} item={items[index]} aria-label={items[index].label} classNames='py-1 text-sm'>
                <span>{budget && <BudgetMark state={budget.state} />}</span>
                <Layout.Flex column classNames='min-w-0'>
                  <span className='truncate' title={name}>
                    {name}
                  </span>
                  {stage !== undefined && <span className='truncate text-xs text-fg-muted'>{stage}</span>}
                  <Layout.Flex align='center' gap='xs' classNames='text-xs text-fg-muted whitespace-nowrap'>
                    <Icon.Icon
                      icon={metric.direction === 'higher' ? 'ph--arrow-up--regular' : 'ph--arrow-down--regular'}
                      size='xs'
                    />
                    {t(metric.direction === 'higher' ? 'detail.higher.label' : 'detail.lower.label')}
                  </Layout.Flex>
                </Layout.Flex>
                {budget ? <BudgetBar budget={budget} /> : <span />}
                <Layout.Flex column classNames='text-end tabular-nums'>
                  <span className='font-medium'>{formatValue(metric.value, metric)}</span>
                  {budget && allowed !== undefined && (
                    <span className='text-xs text-fg-muted whitespace-nowrap'>
                      {Number.isFinite(budget.usage) && `${formatPercent(budget.usage)} · `}
                      {t(metric.limit === undefined ? 'detail.of-target.label' : 'detail.of-limit.label', {
                        value: formatValue(allowed, metric),
                      })}
                    </span>
                  )}
                </Layout.Flex>
              </Listbox.Item>
            );
          })}
        </Listbox.Content>
      </Listbox.Root>
    </Layout.Container>
  );
};

BudgetList.displayName = 'BudgetList';
