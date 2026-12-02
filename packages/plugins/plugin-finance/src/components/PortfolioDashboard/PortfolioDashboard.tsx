//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo } from 'react';

import { Format } from '@dxos/echo/Format';
import { Plot, type PlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TablePropertyDefinition } from '@dxos/react-ui-table';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Select from '@dxos/react-ui/Select';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import * as Analytics from '../../analytics/Analytics.ts';
import {
  COMPOSITION_GROUPS,
  type CompositionGroup,
  type DashboardModel,
  type DashboardView,
  type Figure,
  type HoldingRow,
  LEDGER_TABS,
  type LedgerTab,
} from '../../dashboard/model.ts';
import { FinanceNamespace } from '../../namespace.ts';
import { FilterPopover } from './FilterPopover.tsx';
import { MASK, type MoneyFormat, moneyFormat, percent } from './format.ts';

export type PortfolioDashboardProps = {
  model: DashboardModel;
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  /** Blurs absolute amounts and masks chart values; percentages stay visible. */
  privacy?: boolean;
  onPrivacyChange?: (privacy: boolean) => void;
  /** Currency amounts are shown in; converted from base at the latest rate. */
  displayCurrency?: string;
  onDisplayCurrencyChange?: (currency: string) => void;
  onHoldingClick?: (row: HoldingRow) => void;
};

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  values.some((candidate) => candidate === value);

/**
 * A portfolio's dashboard: headline figures, value against deposits over time, composition, holdings, returns,
 * cash and P&L, quarterly performance, fees and the transaction ledger, all narrowed by the account and asset-class
 * filters. Charts are react-ui-plot; tables are react-ui-table.
 */
export const PortfolioDashboard = Util.composable<HTMLDivElement, PortfolioDashboardProps>(
  (
    {
      model,
      view,
      onViewChange,
      privacy = false,
      onPrivacyChange,
      displayCurrency,
      onDisplayCurrencyChange,
      onHoldingClick,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(FinanceNamespace.key);
    const currency = displayCurrency ?? model.baseCurrency;
    const cents = (value: number) => Math.round(value * 100) / 100;
    const money = useMemo(
      () => moneyFormat(currency, currency === model.baseCurrency ? 1 : (model.rates[currency] ?? 1)),
      [currency, model.baseCurrency, model.rates],
    );
    const currencies = useMemo(
      () => [...new Set([model.baseCurrency, ...Object.keys(model.rates)])].sort(),
      [model.baseCurrency, model.rates],
    );
    const amount = (value: number | undefined, options?: { signed?: boolean; compact?: boolean }) => (
      <Amount privacy={privacy}>{value === undefined ? '—' : money.format(value, options)}</Amount>
    );

    return (
      <div
        {...Util.composableProps(props, { classNames: 'flex flex-col gap-4 p-4 min-w-0' })}
        ref={forwardedRef}
        data-testid='finance.dashboard'
      >
        {/* Filters and display options. */}
        <div className='flex flex-wrap items-center gap-2'>
          <FilterPopover
            label={t('filter.accounts.label')}
            icon='ph--bank--regular'
            testId='finance.dashboard.accounts'
            resetLabel={t('filter.reset.label')}
            options={model.accountOptions.map((option) => ({
              id: option.id,
              label: `${option.name} · ${option.institution}`,
              weight: option.weight,
              selected: option.selected,
            }))}
            onChange={(accounts) => onViewChange({ ...view, accounts })}
          />
          <FilterPopover
            label={t('filter.classes.label')}
            icon='ph--shapes--regular'
            testId='finance.dashboard.classes'
            resetLabel={t('filter.reset.label')}
            options={model.classOptions.map((option) => ({
              id: option.id,
              label: t(`asset-class.${option.id}.label`, { defaultValue: option.id }),
              weight: option.weight,
              selected: option.selected,
            }))}
            onChange={(classes) => onViewChange({ ...view, classes })}
          />
          <span className='grow' />
          {currencies.length > 1 && onDisplayCurrencyChange && (
            <div className='w-24'>
              <Select.Root
                value={[currency]}
                onValueChange={({ value: [value] }) => value && onDisplayCurrencyChange(value)}
                items={currencies.map((code) => ({ value: code, label: code }))}
              >
                <Select.Trigger classNames='w-24' data-testid='finance.dashboard.currency' />
                <Select.Content>
                  {currencies.map((code) => (
                    <Select.Item key={code} item={{ value: code, label: code }} />
                  ))}
                </Select.Content>
              </Select.Root>
            </div>
          )}
          {onPrivacyChange && (
            <Button.Root
              variant='ghost'
              icon={privacy ? 'ph--eye-slash--regular' : 'ph--eye--regular'}
              iconOnly
              label={t(privacy ? 'privacy.off.label' : 'privacy.on.label')}
              onClick={() => onPrivacyChange(!privacy)}
              data-testid='finance.dashboard.privacy'
            />
          )}
        </div>

        {/* Hero KPIs. */}
        <div className='grid gap-2 grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]' data-testid='finance.dashboard.hero'>
          <Kpi label={t('kpi.value.label')} testId='finance.dashboard.kpi.value'>
            <span className='text-2xl'>{amount(model.hero.value)}</span>
            <span className='text-sm text-description'>
              {t('kpi.equity.label')} {amount(model.hero.equity, { compact: true })} · {t('kpi.cash.label')}{' '}
              {amount(model.hero.cash, { compact: true })}
            </span>
          </Kpi>
          <Kpi label={t('kpi.pnl.label')} testId='finance.dashboard.kpi.pnl'>
            <span className={mx('text-2xl', tone(model.hero.pnl))}>{amount(model.hero.pnl, { signed: true })}</span>
            <span className='text-sm text-description'>
              {t('kpi.pnl-percent.label', { value: percent(model.hero.pnlPercent) })}
            </span>
          </Kpi>
          <Kpi label={t('kpi.twr.label')} testId='finance.dashboard.kpi.twr'>
            <span className={mx('text-2xl', tone(model.hero.twrAnnualized))}>{percent(model.hero.twrAnnualized)}</span>
            <span className='text-sm text-description'>{t('kpi.twr.description')}</span>
          </Kpi>
          <Kpi label={t('kpi.mwr.label')} testId='finance.dashboard.kpi.mwr'>
            <span className={mx('text-2xl', tone(model.hero.mwr))}>
              {model.filtered ? t('kpi.not-available.label') : percent(model.hero.mwr)}
            </span>
            <span className='text-sm text-description'>
              {model.filtered ? t('kpi.filtered.label') : t('kpi.mwr.description')}
            </span>
          </Kpi>
        </div>

        {/* Value over time. */}
        <Section
          title={t(`chart.${view.mode}.title`)}
          testId='finance.dashboard.chart'
          actions={
            <>
              <ToggleGroup.Root
                type='single'
                value={view.mode}
                onValueChange={(next) => isOneOf(Analytics.CHART_MODES, next) && onViewChange({ ...view, mode: next })}
                aria-label={t('chart.mode.label')}
              >
                {Analytics.CHART_MODES.map((mode) => (
                  <ToggleGroup.Item key={mode} value={mode} data-testid={`finance.dashboard.chart.mode.${mode}`}>
                    {t(`chart.mode.${mode}.label`)}
                  </ToggleGroup.Item>
                ))}
              </ToggleGroup.Root>
              <ToggleGroup.Root
                type='single'
                value={view.range}
                onValueChange={(next) => isOneOf(Analytics.RANGES, next) && onViewChange({ ...view, range: next })}
                aria-label={t('chart.range.label')}
              >
                {Analytics.RANGES.map((range) => (
                  <ToggleGroup.Item key={range} value={range} data-testid={`finance.dashboard.chart.range.${range}`}>
                    {t(`chart.range.${range}.label`)}
                  </ToggleGroup.Item>
                ))}
              </ToggleGroup.Root>
            </>
          }
        >
          <ValueChart model={model} mode={view.mode} money={money} privacy={privacy} />
        </Section>

        <div className='grid gap-4 lg:grid-cols-2'>
          {/* Composition. */}
          <Section
            title={t('composition.title')}
            testId='finance.dashboard.composition'
            actions={
              <ToggleGroup.Root
                type='single'
                value={view.composition}
                onValueChange={(next) =>
                  isOneOf(COMPOSITION_GROUPS, next) && onViewChange({ ...view, composition: next })
                }
                aria-label={t('composition.group.label')}
              >
                {COMPOSITION_GROUPS.map((group: CompositionGroup) => (
                  <ToggleGroup.Item key={group} value={group}>
                    {t(`composition.${group}.label`)}
                  </ToggleGroup.Item>
                ))}
              </ToggleGroup.Root>
            }
          >
            <ul className='flex flex-col gap-1.5'>
              {model.composition.slice(0, 10).map((slice) => (
                <li key={slice.group} className='grid grid-cols-[8rem_1fr_6rem_3.5rem] items-center gap-2 text-sm'>
                  <span className='truncate'>
                    {view.composition === 'assetClass'
                      ? t(`asset-class.${slice.group}.label`, { defaultValue: slice.group })
                      : slice.group}
                  </span>
                  <span className='block h-2.5 rounded-sm bg-separator overflow-hidden'>
                    <span
                      className='block h-full rounded-sm bg-accent-bg'
                      style={{ width: `${Math.max(1, Math.round(slice.weight * 100))}%` }}
                    />
                  </span>
                  <span className='text-end tabular-nums'>{amount(slice.value, { compact: true })}</span>
                  <span className='text-end text-description tabular-nums'>
                    {percent(slice.weight, { signed: false })}
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          {/* Returns, and cash and P&L. */}
          <div className='grid gap-4 sm:grid-cols-2'>
            <Section title={t('returns.title')} testId='finance.dashboard.returns'>
              <Figures figures={model.returns} render={(figure) => percent(figure.value)} t={t} prefix='returns' />
            </Section>
            <Section title={t('cash-pnl.title')} testId='finance.dashboard.cash-pnl'>
              <Figures
                figures={model.cashAndPnl}
                render={(figure) => amount(figure.value, { compact: true })}
                t={t}
                prefix='cash-pnl'
              />
            </Section>
          </div>
        </div>

        {/* Holdings. */}
        <Section
          title={t('holdings.title', { count: model.holdings.length })}
          testId='finance.dashboard.holdings'
          classNames='h-[26rem]'
        >
          <DynamicTable
            name='org.dxos.plugin.finance.dashboard.holdings'
            properties={holdingColumns(t, privacy)}
            rows={model.holdings.map((row) => ({
              id: row.id,
              symbol: row.symbol,
              name: row.name,
              assetClass: t(`asset-class.${row.assetClass}.label`, { defaultValue: row.assetClass }),
              weight: Math.round(row.weight * 10_000) / 10_000,
              value: privacy ? MASK : cents(money.convert(row.value)),
              unrealizedPnl:
                privacy || row.unrealizedPnl === undefined ? MASK : cents(money.convert(row.unrealizedPnl)),
              cost: privacy || row.cost === undefined ? MASK : cents(money.convert(row.cost)),
              accounts: row.accounts,
              quantity: row.quantity,
              lastPrice: row.lastPrice,
              currency: row.currency,
            }))}
            onRowClick={(row: { id: string }) => {
              const holding = model.holdings.find((candidate) => candidate.id === row.id);
              if (holding && onHoldingClick) {
                onHoldingClick(holding);
              }
            }}
          />
        </Section>

        <div className='grid gap-4 lg:grid-cols-2'>
          {/* Quarterly performance. */}
          <Section title={t('quarters.title')} testId='finance.dashboard.quarters' classNames='h-[22rem]'>
            <DynamicTable
              name='org.dxos.plugin.finance.dashboard.quarters'
              properties={quarterColumns(t, privacy)}
              rows={[...model.quarters].reverse().map((quarter) => ({
                id: quarter.quarter,
                quarter: quarter.quarter,
                start: privacy ? MASK : Math.round(money.convert(quarter.start)),
                flows: privacy ? MASK : Math.round(money.convert(quarter.flows)),
                end: privacy ? MASK : Math.round(money.convert(quarter.end)),
                gain: privacy ? MASK : Math.round(money.convert(quarter.gain)),
                twr: Math.round(quarter.twr * 10_000) / 10_000,
              }))}
            />
            <p className='text-sm text-description pt-2'>{quarterSummary(model.quarters, t)}</p>
          </Section>

          {/* Fees. */}
          <Section title={t('fees.title')} testId='finance.dashboard.fees' classNames='h-[22rem]'>
            {model.fees.length === 0 ? (
              <p className='text-sm text-description'>{t('fees.empty.label')}</p>
            ) : (
              <Plot
                classNames='h-full'
                data={toPlotData([t('fees.account.label'), t('fees.value.label')], model.fees, money)}
                options={{ type: 'bar', horizontal: true, grid: true, masked: privacy }}
              />
            )}
          </Section>
        </div>

        {/* Transactions ledger. */}
        <Section
          title={t('ledger.title', { count: model.ledger.length })}
          testId='finance.dashboard.ledger'
          classNames='h-[28rem]'
          actions={
            <ToggleGroup.Root
              type='single'
              value={view.ledger}
              onValueChange={(next) => isOneOf(LEDGER_TABS, next) && onViewChange({ ...view, ledger: next })}
              aria-label={t('ledger.tabs.label')}
            >
              {LEDGER_TABS.map((tab: LedgerTab) => (
                <ToggleGroup.Item key={tab} value={tab} data-testid={`finance.dashboard.ledger.${tab}`}>
                  {t(`ledger.${tab}.label`)}
                </ToggleGroup.Item>
              ))}
            </ToggleGroup.Root>
          }
        >
          <DynamicTable
            name={`org.dxos.plugin.finance.dashboard.ledger.${view.ledger}`}
            properties={ledgerColumns(t, money.currency, privacy)}
            rows={model.ledger.slice(0, 2000).map((row) => ({
              ...row,
              kind: t(`kind.${row.kind}.label`, { defaultValue: row.kind }),
              amount: privacy ? MASK : row.amount,
              baseAmount: privacy ? MASK : cents(money.convert(row.baseAmount)),
            }))}
          />
        </Section>
      </div>
    );
  },
);

PortfolioDashboard.displayName = 'PortfolioDashboard';

type Translate = ReturnType<typeof Hooks.useTranslation>['t'];

const tone = (value: number | undefined) =>
  value === undefined || value === 0 ? undefined : value > 0 ? 'text-success' : 'text-error';

/** An absolute amount, blurred in privacy mode. */
const Amount = ({ privacy, children }: PropsWithChildren<{ privacy: boolean }>) => (
  <span className={mx('tabular-nums', privacy && 'blur-sm select-none')} data-private={privacy || undefined}>
    {children}
  </span>
);

const Kpi = ({ label, testId, children }: PropsWithChildren<{ label: string; testId: string }>) => (
  <div className='flex flex-col gap-1 rounded-md border border-separator bg-base-surface p-3' data-testid={testId}>
    <span className='text-sm text-description'>{label}</span>
    {children}
  </div>
);

const Section = ({
  title,
  testId,
  actions,
  classNames,
  children,
}: PropsWithChildren<{ title: string; testId: string; actions?: React.ReactNode; classNames?: string }>) => (
  <section
    className={mx('flex flex-col gap-2 rounded-md border border-separator bg-base-surface p-3 min-w-0', classNames)}
    data-testid={testId}
  >
    <header className='flex flex-wrap items-center gap-2'>
      <h2 className='grow text-base font-medium'>{title}</h2>
      {actions}
    </header>
    <div className='flex flex-col dx-grow'>{children}</div>
  </section>
);

const Figures = ({
  figures,
  render,
  t,
  prefix,
}: {
  figures: readonly Figure[];
  render: (figure: Figure) => React.ReactNode;
  t: Translate;
  prefix: string;
}) => (
  <dl className='grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm'>
    {figures.map((figure) => (
      <React.Fragment key={figure.id}>
        <dt className='text-description'>{t(`${prefix}.${figure.id}.label`)}</dt>
        <dd className='text-end tabular-nums' data-testid={`finance.dashboard.${prefix}.${figure.id}`}>
          {figure.value === undefined ? '—' : render(figure)}
        </dd>
      </React.Fragment>
    ))}
  </dl>
);

const ValueChart = ({
  model,
  mode,
  money,
  privacy,
}: {
  model: DashboardModel;
  mode: Analytics.ChartMode;
  money: MoneyFormat;
  privacy: boolean;
}) => {
  const { t } = Hooks.useTranslation(FinanceNamespace.key);
  const data = useMemo((): PlotData => {
    const portfolio = t('chart.series.portfolio.label');
    const deposits = t('chart.series.deposits.label');
    if (mode === 'value') {
      return {
        columns: [t('chart.series.date.label'), portfolio, deposits],
        rows: model.chart.rows.map((row) => [
          row.date,
          Math.round(money.convert(row.portfolio)),
          row.deposits === undefined ? null : Math.round(money.convert(row.deposits)),
        ]),
      };
    }
    return {
      columns: [t('chart.series.date.label'), portfolio],
      rows: model.chart.rows.map((row) => [row.date, Math.round(row.portfolio * 10_000) / 100]),
    };
  }, [model.chart.rows, mode, money, t]);

  if (model.chart.rows.length === 0) {
    return <p className='text-sm text-description'>{t('chart.empty.label')}</p>;
  }
  return (
    <Plot
      classNames='h-[20rem]'
      data={data}
      options={{
        type: 'line',
        grid: true,
        dashed: [t('chart.series.deposits.label')],
        // Percentages stay visible in privacy mode; only absolute values are masked.
        masked: privacy && mode === 'value',
      }}
    />
  );
};

const toPlotData = (
  columns: [string, string],
  values: readonly { readonly group: string; readonly value: number }[],
  money: MoneyFormat,
): PlotData => ({ columns, rows: values.map((entry) => [entry.group, Math.round(money.convert(entry.value))]) });

/** Masked amounts are text, so their columns switch to the string format in privacy mode. */
const moneyColumn = (privacy: boolean) => (privacy ? Format.TypeFormat.String : Format.TypeFormat.Number);

const holdingColumns = (t: Translate, privacy: boolean): TablePropertyDefinition[] => [
  { name: 'symbol', format: Format.TypeFormat.String, title: t('holding.symbol.label'), size: 90 },
  { name: 'name', format: Format.TypeFormat.String, title: t('holding.name.label'), size: 200 },
  { name: 'assetClass', format: Format.TypeFormat.String, title: t('holding.class.label'), size: 100 },
  { name: 'weight', format: Format.TypeFormat.Percent, title: t('holding.weight.label'), size: 80 },
  { name: 'value', format: moneyColumn(privacy), size: 120, title: t('holding.value.label') },
  { name: 'unrealizedPnl', format: moneyColumn(privacy), size: 120, title: t('holding.pnl.label') },
  { name: 'cost', format: moneyColumn(privacy), size: 120, title: t('holding.cost.label') },
  { name: 'accounts', format: Format.TypeFormat.String, title: t('holding.accounts.label'), size: 160 },
  { name: 'quantity', format: Format.TypeFormat.Number, title: t('holding.quantity.label'), size: 100 },
  { name: 'lastPrice', format: Format.TypeFormat.Number, title: t('holding.last-price.label'), size: 100 },
  { name: 'currency', format: Format.TypeFormat.String, title: t('holding.currency.label'), size: 70 },
];

const quarterColumns = (t: Translate, privacy: boolean): TablePropertyDefinition[] => [
  { name: 'quarter', format: Format.TypeFormat.String, title: t('quarter.quarter.label'), size: 90 },
  { name: 'start', format: moneyColumn(privacy), size: 120, title: t('quarter.start.label') },
  { name: 'flows', format: moneyColumn(privacy), size: 120, title: t('quarter.flows.label') },
  { name: 'end', format: moneyColumn(privacy), size: 120, title: t('quarter.end.label') },
  { name: 'gain', format: moneyColumn(privacy), size: 120, title: t('quarter.gain.label') },
  { name: 'twr', format: Format.TypeFormat.Percent, title: t('quarter.twr.label'), size: 90 },
];

const ledgerColumns = (t: Translate, currency: string, privacy: boolean): TablePropertyDefinition[] => [
  { name: 'date', format: Format.TypeFormat.String, title: t('ledger.date.label'), size: 120 },
  { name: 'account', format: Format.TypeFormat.String, title: t('ledger.account.label'), size: 120 },
  { name: 'kind', format: Format.TypeFormat.String, title: t('ledger.kind.label'), size: 100 },
  { name: 'instrument', format: Format.TypeFormat.String, title: t('ledger.instrument.label'), size: 90 },
  { name: 'quantity', format: Format.TypeFormat.Number, title: t('ledger.quantity.label'), size: 90 },
  { name: 'price', format: Format.TypeFormat.Number, title: t('ledger.price.label'), size: 100 },
  { name: 'amount', format: moneyColumn(privacy), size: 120, title: t('ledger.amount.label') },
  { name: 'currency', format: Format.TypeFormat.String, title: t('ledger.currency.label'), size: 70 },
  { name: 'baseAmount', format: moneyColumn(privacy), size: 130, title: t('ledger.base-amount.label', { currency }) },
  { name: 'note', format: Format.TypeFormat.String, title: t('ledger.note.label'), size: 220 },
];

/** The median quarterly return and how many quarters gained. */
const quarterSummary = (quarters: readonly Analytics.Quarter[], t: Translate): string => {
  if (quarters.length === 0) {
    return '';
  }
  const sorted = quarters.map((quarter) => quarter.twr).sort((left, right) => left - right);
  const median = sorted[Math.floor(sorted.length / 2)];
  const positive = quarters.filter((quarter) => quarter.twr > 0).length;
  return t('quarters.summary.label', { median: percent(median), positive, count: quarters.length });
};
