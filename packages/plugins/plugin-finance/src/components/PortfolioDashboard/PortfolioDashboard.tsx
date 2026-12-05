//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Format } from '@dxos/echo/Format';
import { Board, type Layout as BoardLayout, type GridPosition } from '@dxos/react-ui-board';
import { Dashboard } from '@dxos/react-ui-dashboard';
import { Plot, type PlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TablePropertyDefinition } from '@dxos/react-ui-table';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Select from '@dxos/react-ui/Select';
import * as Status from '@dxos/react-ui/Status';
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
import { CELL_GAP, fitBoard } from './fit-board.ts';
import { MASK, type MoneyFormat, moneyFormat, percent } from './format.ts';

/** The dashboard's tiles, in reading order. */
export const DASHBOARD_TILES = [
  'kpis',
  'chart',
  'composition',
  'returns',
  'cash-pnl',
  'holdings',
  'quarters',
  'fees',
  'activity',
  'ledger',
] as const;
export type DashboardTile = (typeof DASHBOARD_TILES)[number];

/** Where each tile sits on a 12-column board until the viewer moves it. */
export const DEFAULT_DASHBOARD_LAYOUT: Readonly<Record<DashboardTile, GridPosition>> = {
  'kpis': { x: 0, y: 0, w: 12, h: 2 },
  'chart': { x: 0, y: 2, w: 12, h: 5 },
  'composition': { x: 0, y: 7, w: 6, h: 4 },
  'returns': { x: 6, y: 7, w: 3, h: 4 },
  'cash-pnl': { x: 9, y: 7, w: 3, h: 4 },
  'holdings': { x: 0, y: 11, w: 12, h: 6 },
  'quarters': { x: 0, y: 17, w: 6, h: 5 },
  'fees': { x: 6, y: 17, w: 6, h: 5 },
  'activity': { x: 0, y: 22, w: 12, h: 3 },
  'ledger': { x: 0, y: 25, w: 12, h: 7 },
};

/** The default layout with any saved positions laid over it, so a tile added later still has a place. */
export const dashboardLayout = (saved?: Readonly<Record<string, GridPosition>>): BoardLayout => ({
  items: { ...DEFAULT_DASHBOARD_LAYOUT, ...saved },
});

/** The element's content width in rem, tracked as it resizes. */
const useWidthRem = (ref: React.RefObject<HTMLElement | null>): number | undefined => {
  const remInPx = Hooks.usePx(1);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const update = () => setWidth(element.clientWidth / remInPx);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, remInPx]);
  return width;
};

export type PortfolioDashboardProps = {
  model: DashboardModel;
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  /** Tile positions; tiles are dragged and resized only when `onLayoutChange` is given. */
  layout?: BoardLayout;
  onLayoutChange?: (layout: BoardLayout) => void;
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
 * A portfolio's dashboard: a board of tiles the viewer arranges (react-ui-board) — headline figures
 * (react-ui-dashboard stats), value against deposits over time, composition, returns, cash and P&L, holdings,
 * quarterly performance, fees, transaction activity and the ledger — all narrowed by the account and asset-class
 * filters. Charts are react-ui-plot; tables are react-ui-table.
 */
export const PortfolioDashboard = Util.composable<HTMLDivElement, PortfolioDashboardProps>(
  (
    {
      model,
      view,
      onViewChange,
      layout = dashboardLayout(),
      onLayoutChange,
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
    const boardRef = useRef<HTMLDivElement>(null);
    const width = useWidthRem(boardRef);
    const fit = useMemo(() => fitBoard(layout, width, DASHBOARD_TILES), [layout, width]);
    // A stacked board is derived from the saved one, so it is not edited: dragging there would overwrite the wide layout.
    const editable = Boolean(onLayoutChange) && !fit.stacked;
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

    const tiles: Record<DashboardTile, { title: string; actions?: ReactNode; body: ReactNode }> = {
      'kpis': {
        title: t('kpis.title'),
        body: (
          <TileBody testId='finance.dashboard.hero'>
            <Dashboard.Stats>
              <Kpi label={t('kpi.value.label')} testId='finance.dashboard.kpi.value'>
                <Dashboard.StatValue>{amount(model.hero.value)}</Dashboard.StatValue>
                <span className='truncate text-sm text-description'>
                  {t('kpi.equity.label')} {amount(model.hero.equity, { compact: true })} · {t('kpi.cash.label')}{' '}
                  {amount(model.hero.cash, { compact: true })}
                  {model.hero.unpriced > 0 && <> · {t('kpi.unpriced.label', { count: model.hero.unpriced })}</>}
                </span>
              </Kpi>
              <Kpi label={t('kpi.pnl.label')} testId='finance.dashboard.kpi.pnl'>
                <Dashboard.StatValue classNames={tone(model.hero.pnl)}>
                  {amount(model.hero.pnl, { signed: true })}
                </Dashboard.StatValue>
                <span className='truncate text-sm text-description'>
                  {t('kpi.pnl-percent.label', { value: percent(model.hero.pnlPercent) })}
                </span>
              </Kpi>
              <Kpi label={t('kpi.twr.label')} testId='finance.dashboard.kpi.twr'>
                <Dashboard.StatValue
                  classNames={tone(model.hero.twrAnnualized)}
                  value={percent(model.hero.twrAnnualized)}
                />
                <span className='truncate text-sm text-description'>{t('kpi.twr.description')}</span>
              </Kpi>
              <Kpi label={t('kpi.mwr.label')} testId='finance.dashboard.kpi.mwr'>
                <Dashboard.StatValue
                  classNames={tone(model.hero.mwr)}
                  value={model.filtered ? t('kpi.not-available.label') : percent(model.hero.mwr)}
                />
                <span className='truncate text-sm text-description'>
                  {model.filtered ? t('kpi.filtered.label') : t('kpi.mwr.description')}
                </span>
              </Kpi>
            </Dashboard.Stats>
          </TileBody>
        ),
      },
      'chart': {
        title: t(`chart.${view.mode}.title`),
        actions: (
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
            <Dashboard.Ranges aria-label={t('chart.range.label')}>
              {Analytics.RANGES.map((range) => (
                <Dashboard.Range key={range} value={range} data-testid={`finance.dashboard.chart.range.${range}`}>
                  {t(`chart.range.${range}.label`)}
                </Dashboard.Range>
              ))}
            </Dashboard.Ranges>
          </>
        ),
        body: (
          <TileBody testId='finance.dashboard.chart'>
            <ValueChart model={model} mode={view.mode} money={money} privacy={privacy} />
          </TileBody>
        ),
      },
      'composition': {
        title: t('composition.title'),
        actions: (
          <ToggleGroup.Root
            type='single'
            value={view.composition}
            onValueChange={(next) => isOneOf(COMPOSITION_GROUPS, next) && onViewChange({ ...view, composition: next })}
            aria-label={t('composition.group.label')}
          >
            {COMPOSITION_GROUPS.map((group: CompositionGroup) => (
              <ToggleGroup.Item key={group} value={group}>
                {t(`composition.${group}.label`)}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
        ),
        body: (
          <TileBody testId='finance.dashboard.composition'>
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
          </TileBody>
        ),
      },
      'returns': {
        title: t('returns.title'),
        body: (
          <TileBody testId='finance.dashboard.returns'>
            <Figures figures={model.returns} render={(figure) => percent(figure.value)} t={t} prefix='returns' />
          </TileBody>
        ),
      },
      'cash-pnl': {
        title: t('cash-pnl.title'),
        body: (
          <TileBody testId='finance.dashboard.cash-pnl'>
            <Figures
              figures={model.cashAndPnl}
              render={(figure) => amount(figure.value, { compact: true })}
              t={t}
              prefix='cash-pnl'
            />
          </TileBody>
        ),
      },
      'holdings': {
        title:
          model.hero.unpriced > 0
            ? t('holdings.unpriced.title', { count: model.holdings.length, unpriced: model.hero.unpriced })
            : t('holdings.title', { count: model.holdings.length }),
        body: (
          <TileBody testId='finance.dashboard.holdings'>
            <DynamicTable
              name='org.dxos.plugin.finance.dashboard.holdings'
              properties={holdingColumns(t, privacy)}
              rows={model.holdings.map((row) => ({
                id: row.id,
                symbol: row.symbol,
                name: row.name,
                assetClass: t(`asset-class.${row.assetClass}.label`, { defaultValue: row.assetClass }),
                // An unpriced holding shows blanks, so its 0 is not read as worthless.
                weight: row.unpriced ? undefined : Math.round(row.weight * 10_000) / 10_000,
                value: privacy ? MASK : row.unpriced ? undefined : cents(money.convert(row.value)),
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
          </TileBody>
        ),
      },
      'quarters': {
        title: t('quarters.title'),
        body: (
          <TileBody testId='finance.dashboard.quarters'>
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
          </TileBody>
        ),
      },
      'fees': {
        title: t('fees.title'),
        body: (
          <TileBody testId='finance.dashboard.fees'>
            {model.fees.length === 0 ? (
              <Status.Empty>{t('fees.empty.label')}</Status.Empty>
            ) : (
              <PlotFrame>
                <Plot
                  classNames='dx-cover'
                  data={toPlotData([t('fees.account.label'), t('fees.value.label')], model.fees, money)}
                  options={{ type: 'bar', horizontal: true, grid: true, masked: privacy }}
                />
              </PlotFrame>
            )}
          </TileBody>
        ),
      },
      'activity': {
        title: t('activity.title'),
        body: (
          <TileBody testId='finance.dashboard.activity'>
            <Dashboard.Activity data={model.activity} weeks={52} endDate={model.chart.end} />
          </TileBody>
        ),
      },
      'ledger': {
        title: t('ledger.title', { count: model.ledger.length }),
        actions: (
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
        ),
        body: (
          <TileBody testId='finance.dashboard.ledger'>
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
          </TileBody>
        ),
      },
    };

    return (
      <div
        {...Util.composableProps(props, { classNames: 'flex flex-col flex-1 w-full min-w-0 h-full' })}
        ref={forwardedRef}
        data-testid='finance.dashboard'
      >
        {/* Filters and display options. */}
        <Layout.Flex wrap gap='sm' align='center' classNames='p-2'>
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
          {editable && onLayoutChange && (
            <Button.Root
              variant='ghost'
              icon='ph--layout--regular'
              label={t('layout.reset.label')}
              onClick={() => onLayoutChange(dashboardLayout())}
              data-testid='finance.dashboard.layout-reset'
            />
          )}
          {currencies.length > 1 && onDisplayCurrencyChange && (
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
        </Layout.Flex>

        <Dashboard.Root
          range={view.range}
          onRangeChange={(range) => isOneOf(Analytics.RANGES, range) && onViewChange({ ...view, range })}
        >
          <Board.Root
            layout={fit.layout}
            mode='float'
            bounds={fit.bounds}
            cellSize={fit.cellSize}
            gap={CELL_GAP}
            initialScroll='start'
            readonly={!editable}
            onChange={editable ? onLayoutChange : undefined}
          >
            <Board.Container ref={boardRef} classNames='dx-grow'>
              <Board.Viewport>
                <Board.Backdrop />
                <Board.Content>
                  {DASHBOARD_TILES.map((id) => {
                    const position = fit.layout.items[id];
                    return position ? (
                      <Board.Cell
                        key={id}
                        item={{ id }}
                        layout={position}
                        draggable={editable}
                        constraints={{ minW: fit.stacked ? 1 : 3, minH: 2 }}
                        // The card's `auto 1fr` rows apply only as a grid, so the body gets the tile's height;
                        // one `full` column keeps the header, which spans that named line, above the body.
                        classNames='grid grid-cols-[[full-start]_minmax(0,1fr)_[full-end]]'
                        title={
                          <>
                            <Card.Title truncate>{tiles[id].title}</Card.Title>
                            {tiles[id].actions && <TileActions>{tiles[id].actions}</TileActions>}
                          </>
                        }
                      >
                        {tiles[id].body}
                      </Board.Cell>
                    ) : null;
                  })}
                </Board.Content>
              </Board.Viewport>
            </Board.Container>
          </Board.Root>
        </Dashboard.Root>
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

/** A KPI card: the react-ui-dashboard stat with a coloured value and a caption. */
const Kpi = ({ label, testId, children }: PropsWithChildren<{ label: string; testId: string }>) => (
  <Dashboard.Stat data-testid={testId}>
    <Dashboard.StatLabel>{label}</Dashboard.StatLabel>
    {children}
  </Dashboard.Stat>
);

/** Gives a plot the tile's remaining height: a plot sizes itself to its container, which a flex item alone does not fix. */
const PlotFrame = ({ children }: PropsWithChildren) => <div className='relative dx-grow'>{children}</div>;

/** A tile's controls, at the end of its header row level with the title; the title truncates first. */
const TileActions = ({ children }: PropsWithChildren) => (
  <Layout.Flex gap='sm' align='center' classNames='shrink-0 me-(--dx-card-title-inset)'>
    {children}
  </Layout.Flex>
);

/**
 * A tile's body: content that fills the tile below its header, aligned with the title past the drag handle.
 * Grid cells are transparent so a table shows the card's surface rather than the grid's own.
 */
const TileBody = ({ testId, children }: PropsWithChildren<{ testId: string }>) => (
  <Layout.Flex
    column
    gap='sm'
    classNames='ps-10 pe-4 pt-1 pb-4 h-full min-h-0 min-w-0 [&_.dx-grid]:[--color-grid-surface:transparent] [&_.dx-grid]:[--color-axis-surface:transparent]'
    data-testid={testId}
  >
    {children}
  </Layout.Flex>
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
    return <Status.Empty>{t('chart.empty.label')}</Status.Empty>;
  }
  return (
    <PlotFrame>
      <Plot
        classNames='dx-cover'
        data={data}
        options={{
          type: 'line',
          grid: true,
          dashed: [t('chart.series.deposits.label')],
          // Percentages stay visible in privacy mode; only absolute values are masked.
          masked: privacy && mode === 'value',
        }}
      />
    </PlotFrame>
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
