//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo } from 'react';

import { Format } from '@dxos/echo/Format';
import { Dashboard } from '@dxos/react-ui-dashboard';
import { Plot, type PlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TablePropertyDefinition } from '@dxos/react-ui-table';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import * as Typography from '@dxos/react-ui/Typography';

import { type CompanyOperation } from '#types';

import { FinanceNamespace } from '../../namespace.ts';
import { percent } from '../PortfolioDashboard/format.ts';
import { companyMetrics } from './metrics.ts';

export type CompanyDashboardProps = {
  financials?: CompanyOperation.CompanyFinancials;
  prices?: { readonly currency?: string; readonly prices: readonly CompanyOperation.PricePoint[] };
  loading?: boolean;
  /** Why the financials or prices could not be loaded. */
  error?: string;
  onRefresh?: () => void;
};

const BILLION = 1e9;

const billions = (value: number | undefined) => (value === undefined ? null : Math.round((value / BILLION) * 10) / 10);

/**
 * A company at a glance from its filings and its price: valuation KPIs, price over five years, revenue and earnings,
 * margins, cash flow and the balance sheet by fiscal year, and the annual figures as a table.
 */
export const CompanyDashboard = ({ financials, prices, loading, error, onRefresh }: CompanyDashboardProps) => {
  const { t } = Hooks.useTranslation(FinanceNamespace.key);
  const metrics = useMemo(() => companyMetrics(financials, prices?.prices), [financials, prices]);
  const money = useMemo(() => compactMoney(financials?.currency ?? prices?.currency ?? 'USD'), [financials, prices]);
  const years = financials?.years ?? [];
  const label = (year: CompanyOperation.AnnualFinancials) => `FY${year.fiscalYear}`;

  const charts = useMemo(() => {
    const priceData: PlotData = {
      columns: [t('company.chart.date.label'), t('company.chart.close.label')],
      rows: (prices?.prices ?? []).map((point) => [point.date, point.close]),
    };
    const earnings: PlotData = {
      columns: [t('company.chart.year.label'), t('company.revenue.label'), t('company.net-income.label')],
      rows: years.map((year) => [label(year), billions(year.revenue), billions(year.netIncome)]),
    };
    const margins: PlotData = {
      columns: [
        t('company.chart.date.label'),
        t('company.gross-margin.label'),
        t('company.operating-margin.label'),
        t('company.net-margin.label'),
      ],
      rows: years.map((year) => [
        year.end,
        ratioPercent(year.grossProfit, year.revenue),
        ratioPercent(year.operatingIncome, year.revenue),
        ratioPercent(year.netIncome, year.revenue),
      ]),
    };
    const cashFlow: PlotData = {
      columns: [t('company.chart.year.label'), t('company.free-cash-flow.label'), t('company.dividends.label')],
      rows: years.map((year) => [label(year), billions(year.freeCashFlow), billions(year.dividendsPaid)]),
    };
    const balance: PlotData = {
      columns: [
        t('company.chart.year.label'),
        t('company.cash.label'),
        t('company.debt.label'),
        t('company.equity.label'),
      ],
      rows: years.map((year) => [label(year), billions(year.cash), billions(year.longTermDebt), billions(year.equity)]),
    };
    return { priceData, earnings, margins, cashFlow, balance };
  }, [prices, years, t]);

  if (!financials && !prices) {
    return (
      <Section title={t('company.title')} onRefresh={onRefresh} loading={loading}>
        {loading ? (
          <Status.Empty>{t('company.loading.label')}</Status.Empty>
        ) : (
          <Status.Empty>{error ?? t('company.empty.label')}</Status.Empty>
        )}
      </Section>
    );
  }

  return (
    <Section
      title={financials?.name ? t('company.named.title', { name: financials.name }) : t('company.title')}
      onRefresh={onRefresh}
      loading={loading}
    >
      <Dashboard.Root>
        <Dashboard.Stats data-testid='finance.company.kpis'>
          <Kpi label={t('company.price.label')} value={metrics.price === undefined ? '—' : money(metrics.price, 2)}>
            <span className={tone(metrics.priceChange)}>
              {t('company.price-change.label', { value: percent(metrics.priceChange) })}
            </span>
          </Kpi>
          <Kpi label={t('company.market-cap.label')} value={money(metrics.marketCap)}>
            {t('company.shares.label', { value: compactNumber(financials?.sharesOutstanding) })}
          </Kpi>
          <Kpi label={t('company.pe.label')} value={multiple(metrics.pe)}>
            {t('company.ps-pb.label', { ps: multiple(metrics.ps), pb: multiple(metrics.pb) })}
          </Kpi>
          <Kpi label={t('company.revenue.label')} value={money(metrics.last?.revenue)}>
            {t('company.cagr.label', { value: percent(metrics.revenueCagr), years: metrics.cagrYears })}
          </Kpi>
          <Kpi label={t('company.net-margin.label')} value={percent(metrics.netMargin, { signed: false })}>
            {t('company.roe.label', { value: percent(metrics.roe, { signed: false }) })}
          </Kpi>
          <Kpi label={t('company.free-cash-flow.label')} value={money(metrics.last?.freeCashFlow)}>
            {t('company.fcf-yield.label', { value: percent(metrics.fcfYield, { signed: false }) })}
          </Kpi>
        </Dashboard.Stats>
      </Dashboard.Root>
      <Layout.Grid gap='md' classNames='grid-cols-1 lg:grid-cols-2'>
        <ChartCard title={t('company.chart.price.title')} testId='finance.company.price'>
          {charts.priceData.rows.length > 0 && (
            <Plot classNames='dx-cover' data={charts.priceData} options={{ type: 'line', grid: true }} />
          )}
        </ChartCard>
        <ChartCard title={t('company.chart.earnings.title')} testId='finance.company.earnings'>
          <Plot classNames='dx-cover' data={charts.earnings} options={{ type: 'bar', grid: true }} />
        </ChartCard>
        <ChartCard title={t('company.chart.margins.title')} testId='finance.company.margins'>
          <Plot classNames='dx-cover' data={charts.margins} options={{ type: 'line', grid: true }} />
        </ChartCard>
        <ChartCard title={t('company.chart.cash-flow.title')} testId='finance.company.cash-flow'>
          <Plot classNames='dx-cover' data={charts.cashFlow} options={{ type: 'bar', grid: true }} />
        </ChartCard>
        <ChartCard title={t('company.chart.balance.title')} testId='finance.company.balance'>
          <Plot classNames='dx-cover' data={charts.balance} options={{ type: 'bar', grid: true }} />
        </ChartCard>
        <ChartCard title={t('company.chart.eps.title')} testId='finance.company.eps'>
          <Plot
            classNames='dx-cover'
            data={{
              columns: [t('company.chart.year.label'), t('company.eps.label')],
              rows: years.map((year) => [label(year), year.eps ?? null]),
            }}
            options={{ type: 'bar', grid: true }}
          />
        </ChartCard>
      </Layout.Grid>
      <div className='relative h-[26rem]' data-testid='finance.company.table'>
        <DynamicTable
          name='org.dxos.plugin.finance.company.annual'
          properties={tableColumns(t, years.map(label))}
          rows={tableRows(t, years, label)}
        />
      </div>
      <Typography.Text classNames='text-sm text-description'>
        {[financials?.source, prices && t('company.prices-source.label')].filter(Boolean).join(' · ')}
        {` · ${t('company.units.label')}`}
      </Typography.Text>
    </Section>
  );
};

type Translate = ReturnType<typeof Hooks.useTranslation>['t'];

const ROWS: ReadonlyArray<readonly [string, keyof CompanyOperation.AnnualFinancials, 'billions' | 'plain']> = [
  ['company.revenue.label', 'revenue', 'billions'],
  ['company.gross-profit.label', 'grossProfit', 'billions'],
  ['company.operating-income.label', 'operatingIncome', 'billions'],
  ['company.net-income.label', 'netIncome', 'billions'],
  ['company.eps.label', 'eps', 'plain'],
  ['company.operating-cash-flow.label', 'operatingCashFlow', 'billions'],
  ['company.capex.label', 'capex', 'billions'],
  ['company.free-cash-flow.label', 'freeCashFlow', 'billions'],
  ['company.dividends.label', 'dividendsPaid', 'billions'],
  ['company.cash.label', 'cash', 'billions'],
  ['company.debt.label', 'longTermDebt', 'billions'],
  ['company.equity.label', 'equity', 'billions'],
  ['company.assets.label', 'assets', 'billions'],
];

const tableColumns = (t: Translate, years: readonly string[]): TablePropertyDefinition[] => [
  { name: 'metric', format: Format.TypeFormat.String, title: t('company.metric.label'), size: 170 },
  ...years.map((year) => ({ name: year, format: Format.TypeFormat.Number, title: year, size: 90 })),
];

const tableRows = (
  t: Translate,
  years: readonly CompanyOperation.AnnualFinancials[],
  label: (year: CompanyOperation.AnnualFinancials) => string,
) =>
  ROWS.map(([key, field, unit]) => ({
    id: field,
    metric: t(key),
    ...Object.fromEntries(
      years.map((year) => {
        const value = year[field];
        return [label(year), typeof value === 'number' ? (unit === 'billions' ? billions(value) : value) : null];
      }),
    ),
  }));

const ratioPercent = (numerator: number | undefined, denominator: number | undefined) =>
  numerator === undefined || !denominator ? null : Math.round((numerator / denominator) * 1000) / 10;

const multiple = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? '—' : `${value.toFixed(1)}×`;

const tone = (value: number | undefined) =>
  value === undefined || value === 0 ? undefined : value > 0 ? 'text-success' : 'text-error';

const compactNumber = (value: number | undefined) =>
  value === undefined
    ? '—'
    : new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 }).format(value);

/** Large amounts in compact notation (`$3.4T`), small ones (a share price) to cents. */
const compactMoney =
  (currency: string) =>
  (value: number | undefined, fractionDigits?: number): string => {
    if (value === undefined || !Number.isFinite(value)) {
      return '—';
    }
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        notation: fractionDigits === undefined ? 'compact' : 'standard',
        maximumFractionDigits: fractionDigits ?? 2,
      }).format(value);
    } catch {
      // An unknown currency code formats as a plain number with its code.
      return `${compactNumber(value)} ${currency}`;
    }
  };

const Section = ({
  title,
  loading,
  onRefresh,
  children,
}: PropsWithChildren<{ title: string; loading?: boolean; onRefresh?: () => void }>) => {
  const { t } = Hooks.useTranslation(FinanceNamespace.key);
  return (
    <Layout.Flex column gap='md' data-testid='finance.company'>
      <Layout.Flex align='center' gap='sm'>
        <Typography.Text asChild classNames='text-lg font-medium grow'>
          <h2>{title}</h2>
        </Typography.Text>
        {onRefresh && (
          <Button.Root
            variant='ghost'
            icon='ph--arrow-clockwise--regular'
            iconOnly
            disabled={loading}
            label={t('company.refresh.label')}
            onClick={onRefresh}
          />
        )}
      </Layout.Flex>
      {children}
    </Layout.Flex>
  );
};

const Kpi = ({ label, value, children }: PropsWithChildren<{ label: string; value: string }>) => (
  <Dashboard.Stat>
    <Dashboard.StatLabel>{label}</Dashboard.StatLabel>
    <Dashboard.StatValue value={value} />
    <span className='truncate text-sm text-description'>{children}</span>
  </Dashboard.Stat>
);

const ChartCard = ({ title, testId, children }: PropsWithChildren<{ title: string; testId: string }>) => (
  <Layout.Flex column gap='sm' asChild classNames='rounded-md border border-separator p-trim-md' data-testid={testId}>
    <section>
      <Typography.Text classNames='font-medium'>{title}</Typography.Text>
      {/* The plot fills its parent, so the chart's fixed height is set on a positioned box around it. */}
      <div className='relative h-56'>{children}</div>
    </section>
  </Layout.Flex>
);
