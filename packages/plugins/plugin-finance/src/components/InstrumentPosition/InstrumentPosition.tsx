//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo } from 'react';

import { Format } from '@dxos/echo/Format';
import { Dashboard } from '@dxos/react-ui-dashboard';
import { Plot, type PlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TablePropertyDefinition } from '@dxos/react-ui-table';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import * as Typography from '@dxos/react-ui/Typography';

import { type PositionModel } from '../../dashboard/position.ts';
import { FinanceNamespace } from '../../namespace.ts';
import { moneyFormat, percent } from '../PortfolioDashboard/format.ts';

export type InstrumentPositionProps = {
  model: PositionModel;
  /** Account names by id, for the trades table. */
  accountNames?: Readonly<Record<string, string>>;
};

const tone = (value: number | undefined) =>
  value === undefined || Math.abs(value) < 0.005 ? undefined : value > 0 ? 'text-success' : 'text-error';

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * The viewer's position in one instrument: KPIs (quantity, value, unrealized and realized P&L, income, total return),
 * its value against the cost still invested over time, and every transaction that names it.
 */
export const InstrumentPosition = ({ model, accountNames = {} }: InstrumentPositionProps) => {
  const { t } = Hooks.useTranslation(FinanceNamespace.key);
  const money = useMemo(() => moneyFormat(model.currency ?? 'USD', 1), [model.currency]);
  const amount = (value: number | undefined, options?: { signed?: boolean }) =>
    value === undefined ? '—' : money.format(value, options);

  const chart = useMemo(
    (): PlotData => ({
      columns: [t('chart.series.date.label'), t('position.chart.value.label'), t('position.chart.cost.label')],
      rows: model.series.map((point) => [point.date, Math.round(point.value), Math.round(point.cost)]),
    }),
    [model.series, t],
  );

  if (model.transactions.length === 0 && model.quantity === 0) {
    return (
      <Section title={t('position.title')}>
        <Status.Empty>{t('position.empty.label')}</Status.Empty>
      </Section>
    );
  }

  const income = model.dividends + model.tax;
  return (
    <Section title={t('position.title')}>
      <Dashboard.Root>
        <Dashboard.Stats data-testid='finance.position.kpis'>
          <Stat label={t('position.quantity.label')}>
            <Dashboard.StatValue value={model.quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })} />
            <Caption>
              {t('position.last-price.label')} {amount(model.markPrice)}
            </Caption>
          </Stat>
          <Stat label={t('position.value.label')}>
            <Dashboard.StatValue value={amount(model.value)} />
            <Caption>
              {t('position.cost.label')} {amount(model.cost)}
            </Caption>
          </Stat>
          <Stat label={t('position.unrealized.label')}>
            <Dashboard.StatValue
              classNames={tone(model.unrealized)}
              value={amount(model.unrealized, { signed: true })}
            />
            <Caption>{model.cost ? percent((model.unrealized ?? 0) / model.cost) : '—'}</Caption>
          </Stat>
          <Stat label={t('position.realized.label')}>
            <Dashboard.StatValue classNames={tone(model.realized)} value={amount(model.realized, { signed: true })} />
            <Caption>
              {t('position.income.label')} {amount(income, { signed: true })}
            </Caption>
          </Stat>
          <Stat label={t('position.total-return.label')}>
            <Dashboard.StatValue classNames={tone(model.totalReturn)} value={percent(model.totalReturn)} />
            <Caption>{t('position.total-return.description')}</Caption>
          </Stat>
        </Dashboard.Stats>
      </Dashboard.Root>
      {model.series.length > 1 && (
        <div className='relative h-64' data-testid='finance.position.chart'>
          <Plot
            classNames='dx-cover'
            data={chart}
            options={{ type: 'line', grid: true, dashed: [t('position.chart.cost.label')] }}
          />
        </div>
      )}
      <div className='relative h-72' data-testid='finance.position.transactions'>
        <DynamicTable
          name='org.dxos.plugin.finance.position.transactions'
          properties={columns(t)}
          rows={model.transactions.map((transaction) => ({
            id: transaction.id,
            date: transaction.date,
            account: transaction.account ? (accountNames[transaction.account] ?? transaction.account) : '',
            kind: t(`kind.${transaction.kind}.label`, { defaultValue: transaction.kind }),
            quantity: transaction.quantity,
            price: transaction.price,
            amount: cents(transaction.amount),
            currency: transaction.currency,
            note: transaction.description ?? '',
          }))}
        />
      </div>
    </Section>
  );
};

type Translate = ReturnType<typeof Hooks.useTranslation>['t'];

const columns = (t: Translate): TablePropertyDefinition[] => [
  { name: 'date', format: Format.TypeFormat.String, title: t('ledger.date.label'), size: 124 },
  { name: 'account', format: Format.TypeFormat.String, title: t('ledger.account.label'), size: 120 },
  { name: 'kind', format: Format.TypeFormat.String, title: t('ledger.kind.label'), size: 90 },
  { name: 'quantity', format: Format.TypeFormat.Number, title: t('ledger.quantity.label'), size: 80 },
  { name: 'price', format: Format.TypeFormat.Number, title: t('ledger.price.label'), size: 90 },
  { name: 'amount', format: Format.TypeFormat.Number, title: t('ledger.amount.label'), size: 110 },
  { name: 'currency', format: Format.TypeFormat.String, title: t('ledger.currency.label'), size: 60 },
  { name: 'note', format: Format.TypeFormat.String, title: t('ledger.note.label'), size: 220 },
];

const Section = ({ title, children }: PropsWithChildren<{ title: string }>) => (
  <Layout.Flex column gap='md' data-testid='finance.position'>
    <Typography.Text asChild classNames='text-lg font-medium'>
      <h2>{title}</h2>
    </Typography.Text>
    {children}
  </Layout.Flex>
);

const Stat = ({ label, children }: PropsWithChildren<{ label: string }>) => (
  <Dashboard.Stat>
    <Dashboard.StatLabel>{label}</Dashboard.StatLabel>
    {children}
  </Dashboard.Stat>
);

const Caption = ({ children }: PropsWithChildren) => (
  <span className='truncate text-sm text-description'>{children}</span>
);
