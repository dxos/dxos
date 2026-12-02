//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj, Query, Ref } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import * as Card from '@dxos/react-ui/Card';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Typography from '@dxos/react-ui/Typography';

import { CompanyDashboard, InstrumentPosition, TradingViewChart } from '#components';
import { CompanyOperation, Finance } from '#types';

import { buildPosition } from '../../dashboard/position.ts';
import * as Ledger from '../../ledger/Ledger.ts';
import { FinanceNamespace } from '../../namespace.ts';
import { resolveTradingViewSymbol } from '../../services/index.ts';

export type InstrumentArticleProps = AppSurface.ObjectArticleProps<Finance.Instrument>;

/** Loads the instrument's filings and prices through the data-source plugins' operations, on mount and on refresh. */
const useCompanyData = (subject: Finance.Instrument, symbol: string | undefined) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const [financials, setFinancials] = useState<CompanyOperation.CompanyFinancials>();
  const [prices, setPrices] = useState<{ currency?: string; prices: readonly CompanyOperation.PricePoint[] }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  // Filings and prices come from separate data-source plugins; either may be absent, so each loads on its own.
  const loadCompany = useCallback(() => {
    if (!invokePromise || !symbol?.trim()) {
      return;
    }
    const options = { spaceId: Obj.getDatabase(subject)?.spaceId };
    setLoading(true);
    setError(undefined);
    void Promise.all([
      invokePromise(CompanyOperation.GetCompanyFinancials, { instrument: Ref.make(subject) }, options).then(
        ({ data, error }) => {
          setFinancials(data);
          return error?.message;
        },
      ),
      invokePromise(CompanyOperation.GetPriceHistory, { instrument: Ref.make(subject), range: '5y' }, options).then(
        ({ data, error }) => {
          setPrices(data);
          return error?.message;
        },
      ),
    ])
      .then((errors) => setError(errors.find((message) => message !== undefined)))
      .finally(() => setLoading(false));
  }, [invokePromise, symbol, subject]);

  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  return { financials, prices, loading, error, loadCompany };
};

/**
 * Article surface for an Instrument: the viewer's position in it across the space's portfolios, the TradingView chart,
 * and the company's filings and price through the data-source plugins' operations.
 */
export const InstrumentArticle = ({ role, subject }: InstrumentArticleProps) => {
  const { t } = UiHooks.useTranslation(FinanceNamespace.key);
  const [instrument] = useObject(subject);
  const tradingViewSymbol = useMemo(() => resolveTradingViewSymbol(instrument), [instrument]);
  const db = useMemo(() => Obj.getDatabase(subject), [subject]);
  const lots = useQuery(db, Filter.type(Finance.Lot));
  const accounts = useQuery(db, Filter.type(Finance.Account));
  // Transactions live in each portfolio's feed, so the query reaches into feeds.
  const transactions = useQuery(
    db,
    db
      ? Query.select(Filter.type(Finance.Transaction)).from(db, { includeFeeds: true })
      : Query.select(Filter.nothing()),
  );
  const position = useMemo(() => {
    const ref = (value: { readonly uri: string } | undefined) => (value ? Ledger.targetId(value) : undefined);
    return buildPosition({
      instrument: { id: subject.id, symbol: instrument.symbol },
      today: new Date().toISOString().slice(0, 10),
      lots: lots.map((lot) => ({
        instrument: Ledger.targetId(lot.instrument),
        symbol: lot.symbol,
        account: ref(lot.account),
        quantity: lot.quantity,
        value: lot.value,
        markPrice: lot.markPrice,
        costBasis: lot.costBasis,
        unrealizedPnl: lot.unrealizedPnl,
        realizedPnl: lot.realizedPnl,
        acquired: lot.acquired,
        sold: lot.sold,
        currency: lot.currency,
      })),
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        date: transaction.date,
        kind: transaction.kind,
        amount: transaction.amount,
        currency: transaction.currency,
        account: ref(transaction.account),
        instrument: ref(transaction.instrument),
        symbol: transaction.symbol,
        quantity: transaction.quantity,
        price: transaction.price,
        commission: transaction.commission,
        description: transaction.description,
      })),
    });
  }, [subject.id, instrument.symbol, lots, transactions]);
  const accountNames = useMemo(
    () => Object.fromEntries(accounts.map((account) => [account.id, account.name ?? account.id])),
    [accounts],
  );
  const { financials, prices, loading, error, loadCompany } = useCompanyData(subject, instrument.symbol);

  return (
    <Panel.Root role={role}>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport classNames='p-4 space-y-4'>
            <header className='flex flex-col gap-1' data-testid='finance.instrument.header'>
              <Typography.Text asChild classNames='text-xl font-medium'>
                <h1>
                  {instrument.symbol}
                  {instrument.name ? ` · ${instrument.name}` : ''}
                </h1>
              </Typography.Text>
              {(instrument.exchange || instrument.sector) && (
                <Typography.Text classNames='text-description'>
                  {[instrument.exchange, instrument.sector, instrument.industry].filter(Boolean).join(' · ')}
                </Typography.Text>
              )}
            </header>
            <InstrumentPosition model={position} accountNames={accountNames} />
            <CompanyDashboard
              financials={financials}
              prices={prices}
              loading={loading}
              error={error}
              onRefresh={loadCompany}
            />
            <Card.Root border={false}>
              <Card.Body>
                <Card.Row>
                  <TradingViewChart symbol={tradingViewSymbol} className='h-[480px] w-full border-0' />
                </Card.Row>
                <Card.Row>
                  <Card.Text variant='muted'>{t('instrument.chart-attribution.label')}</Card.Text>
                </Card.Row>
              </Card.Body>
            </Card.Root>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

export default InstrumentArticle;

InstrumentArticle.displayName = 'InstrumentArticle';
