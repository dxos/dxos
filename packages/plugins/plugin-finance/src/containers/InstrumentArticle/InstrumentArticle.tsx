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
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { FundamentalsPanel, InstrumentPosition, TradingViewChart } from '#components';
import { Finance, FinanceOperation } from '#types';

import { buildPosition } from '../../dashboard/position.ts';
import * as Ledger from '../../ledger/Ledger.ts';
import { FinanceNamespace } from '../../namespace.ts';
import { resolveTradingViewSymbol } from '../../services/index.ts';

export type InstrumentArticleProps = AppSurface.ObjectArticleProps<Finance.Instrument>;

/**
 * Article surface for an Instrument: the viewer's position in it across the space's portfolios, the TradingView chart,
 * and SEC EDGAR fundamentals via an operation.
 */
export const InstrumentArticle = ({ role, subject }: InstrumentArticleProps) => {
  const { t } = UiHooks.useTranslation(FinanceNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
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
  const [fundamentals, setFundamentals] = useState<Finance.FundamentalsSnapshot>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const loadFundamentals = useCallback(() => {
    if (!invokePromise || !instrument.symbol?.trim()) {
      return;
    }
    setLoading(true);
    setError(undefined);
    void invokePromise(
      FinanceOperation.GetInstrumentFundamentals,
      { instrument: Ref.make(subject) },
      { spaceId: Obj.getDatabase(subject)?.spaceId },
    )
      .then(({ data, error }) => {
        if (error) {
          setFundamentals(undefined);
          setError(error.message);
          return;
        }
        setFundamentals(data);
      })
      .finally(() => setLoading(false));
  }, [invokePromise, instrument.symbol, subject]);

  useEffect(() => {
    loadFundamentals();
  }, [loadFundamentals]);

  return (
    <Panel.Root role={role}>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport classNames='p-4 space-y-4'>
            <InstrumentPosition model={position} accountNames={accountNames} />
            <Card.Root border={false}>
              <Card.Header>
                <Layout.Block />
                <Layout.Flex column gap='xs' classNames='min-w-0'>
                  <Card.Title>
                    {instrument.symbol}
                    {instrument.name ? ` · ${instrument.name}` : ''}
                  </Card.Title>
                  {(instrument.exchange || instrument.sector) && (
                    <Card.Text variant='muted'>
                      {[instrument.exchange, instrument.sector, instrument.industry].filter(Boolean).join(' · ')}
                    </Card.Text>
                  )}
                </Layout.Flex>
                <Layout.Block />
              </Card.Header>
              <Card.Body>
                <Card.Row>
                  <TradingViewChart symbol={tradingViewSymbol} className='h-[480px] w-full border-0' />
                </Card.Row>
                <Card.Row>
                  <Card.Text variant='muted'>{t('instrument.chart-attribution.label')}</Card.Text>
                </Card.Row>
              </Card.Body>
            </Card.Root>
            <FundamentalsPanel snapshot={fundamentals} loading={loading} error={error} onRefresh={loadFundamentals} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

export default InstrumentArticle;

InstrumentArticle.displayName = 'InstrumentArticle';
