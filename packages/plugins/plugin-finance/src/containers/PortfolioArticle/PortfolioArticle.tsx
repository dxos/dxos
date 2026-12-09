//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { type Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { log } from '@dxos/log';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { type Layout as BoardLayout } from '@dxos/react-ui-board';
import { ActionToolbar, MenuBuilder, graphActions, isToolbarAction, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Panel from '@dxos/react-ui/Panel';

import { PortfolioDashboard, dashboardLayout } from '#components';
import { Finance, FinanceOperation } from '#types';

import {
  type DashboardInput,
  type DashboardView,
  DEFAULT_VIEW,
  type HoldingRow,
  type PriceInput,
  buildDashboard,
} from '../../dashboard/model.ts';
import * as Ledger from '../../ledger/Ledger.ts';
import { FinanceNamespace } from '../../namespace.ts';
import * as PriceCache from '../../prices/PriceCache.ts';

export type PortfolioArticleProps = AppSurface.ObjectArticleProps<Finance.Portfolio>;

const PRIVACY_KEY = 'org.dxos.plugin.finance.privacy';
const CURRENCY_KEY = 'org.dxos.plugin.finance.display-currency';

/** A per-viewer preference; storage can be unavailable (private windows, previews), so it falls back to `fallback`. */
const readPreference = (key: string, fallback: string): string => {
  try {
    return globalThis.localStorage?.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

const writePreference = (key: string, value: string) => {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // A preference that cannot be stored lasts for the session only.
  }
};

/** A per-viewer string preference, held in state and stored on every change. */
const usePreference = (key: string, fallback: string): [string, (next: string) => void] => {
  const [value, setValue] = useState(() => readPreference(key, fallback));
  const update = useCallback(
    (next: string) => {
      setValue(next);
      writePreference(key, next);
    },
    [key],
  );
  return [value, update];
};

/** Privacy mode, stored per viewer and toggled with ⌘/Ctrl-Shift-H. */
const usePrivacyMode = (): [boolean, (next: boolean) => void] => {
  const [stored, setStored] = usePreference(PRIVACY_KEY, 'false');
  const privacy = stored === 'true';
  const setPrivacy = useCallback((next: boolean) => setStored(String(next)), [setStored]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        setPrivacy(!privacy);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [privacy, setPrivacy]);

  return [privacy, setPrivacy];
};

/** Spaces whose price cache this app session has refreshed, so reopening a dashboard does not fetch again. */
const refreshedSpaces = new Set<string>();

/**
 * The cached closes of the instruments the portfolio holds or held, and the FX rates, for valuing it by day: one
 * query over those instruments' feeds, so another portfolio's instruments cost nothing. The first dashboard opened
 * in a space in an app session brings the cache up to yesterday through `RefreshPriceHistory`; without a price-data
 * plugin that fails quietly and the dashboard values holdings at their last trade price.
 */
const usePriceCache = (
  db: Database.Database | undefined,
  instruments: readonly Finance.Instrument[],
  held: ReadonlySet<string>,
): PriceInput | undefined => {
  const feeds = useQuery(db, Filter.type(Feed.Feed));
  const priced = useMemo(
    () => instruments.filter((instrument) => held.has(instrument.id) || Finance.isFxInstrument(instrument)),
    [instruments, held],
  );
  const priceFeeds = useMemo(() => {
    const owned = new Set(priced.flatMap((instrument) => (instrument.feed ? [Ledger.targetId(instrument.feed)] : [])));
    return feeds.filter((feed) => owned.has(feed.id));
  }, [feeds, priced]);
  const observations = useQuery(
    db,
    priceFeeds.length > 0
      ? Query.select(Filter.type(Finance.Observation)).from(priceFeeds)
      : Query.select(Filter.nothing()),
  );

  const { invokePromise } = Hooks.useOperationInvoker();
  const spaceId = db?.spaceId;
  useEffect(() => {
    if (!invokePromise || !spaceId || refreshedSpaces.has(spaceId)) {
      return;
    }
    refreshedSpaces.add(spaceId);
    void invokePromise(FinanceOperation.RefreshPriceHistory, {}, { spaceId }).then(({ error }) => {
      if (error) {
        log.info('price cache not refreshed', { error: error.message });
      }
    });
  }, [invokePromise, spaceId]);

  return useMemo(
    () => (observations.length === 0 ? undefined : PriceCache.bookOf(observations, priced)),
    [observations, priced],
  );
};

/**
 * The feeds of the given accounts, which hold their history. Read off the space's feeds rather than each account's
 * ref, so the result changes when a feed is made or loads.
 */
const useAccountFeeds = (db: Database.Database | undefined, accounts: readonly Finance.Account[]): Feed.Feed[] => {
  const feeds = useQuery(db, Filter.type(Feed.Feed));
  return useMemo(() => {
    const owned = new Set(accounts.flatMap((account) => (account.feed ? [Ledger.targetId(account.feed)] : [])));
    return feeds.filter((feed) => owned.has(feed.id));
  }, [feeds, accounts]);
};

/**
 * The portfolio dashboard: reads the portfolio's accounts, their lots, and the transactions and valuations in their
 * feeds — two queries over all the feeds, however many accounts there are — with the instruments, and renders
 * {@link PortfolioDashboard}. The toolbar carries the actions other plugins contribute to the portfolio (a connector's
 * import and sync). Privacy mode toggles with ⌘/Ctrl-Shift-H.
 */
export const PortfolioArticle = ({ role, subject, attendableId }: PortfolioArticleProps) => {
  const [portfolio] = useObject(subject);
  const db = useMemo(() => Obj.getDatabase(portfolio), [portfolio]);
  const id = attendableId ?? Obj.getURI(subject);

  const accounts = useQuery(
    db,
    Query.select(Filter.and(Filter.type(Finance.Account), Filter.childOf(subject, { transitive: false }))),
  );
  // Lots are children of their account, so of the portfolio transitively.
  const lots = useQuery(db, Query.select(Filter.and(Filter.type(Finance.Lot), Filter.childOf(subject))));
  const feeds = useAccountFeeds(db, accounts);
  const instruments = useQuery(db, Filter.type(Finance.Instrument));
  const transactions = useQuery(
    db,
    feeds.length > 0 ? Query.select(Filter.type(Finance.Transaction)).from(feeds) : Query.select(Filter.nothing()),
  );
  const valuations = useQuery(
    db,
    feeds.length > 0 ? Query.select(Filter.type(Finance.Valuation)).from(feeds) : Query.select(Filter.nothing()),
  );
  const held = useMemo(
    () =>
      new Set([
        ...lots.map((lot) => Ledger.targetId(lot.instrument)),
        ...transactions.flatMap((transaction) =>
          transaction.instrument ? [Ledger.targetId(transaction.instrument)] : [],
        ),
      ]),
    [lots, transactions],
  );
  const prices = usePriceCache(db, instruments, held);

  const input = useMemo((): DashboardInput => {
    const instrumentsById = new Map(instruments.map((instrument) => [instrument.id, instrument]));
    const accountId = (ref: { readonly uri: string } | undefined) => (ref ? Ledger.targetId(ref) : undefined);
    return {
      baseCurrency: portfolio.baseCurrency ?? 'USD',
      today: new Date().toISOString().slice(0, 10),
      accounts: accounts.map((account) => ({
        id: account.id,
        name: account.name,
        institution: account.institution,
        kind: account.kind,
        number: account.number,
        currency: account.currency,
      })),
      lots: lots.map((lot) => {
        const instrument = lot.instrument.target ?? instrumentsById.get(Ledger.targetId(lot.instrument));
        return {
          instrument: Ledger.targetId(lot.instrument),
          symbol: lot.symbol,
          name: instrument?.name,
          assetClass: instrument?.assetClass,
          account: accountId(lot.account),
          quantity: lot.quantity,
          value: lot.value,
          markPrice: lot.markPrice,
          costBasis: lot.costBasis,
          unrealizedPnl: lot.unrealizedPnl,
          realizedPnl: lot.realizedPnl,
          acquired: lot.acquired,
          sold: lot.sold,
          currency: lot.currency,
          fxRate: lot.fxRate,
        };
      }),
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        date: transaction.date,
        kind: transaction.kind,
        amount: transaction.amount,
        currency: transaction.currency,
        fxRate: transaction.fxRate,
        account: accountId(transaction.account),
        instrument: transaction.instrument ? Ledger.targetId(transaction.instrument) : undefined,
        symbol: transaction.symbol,
        quantity: transaction.quantity,
        price: transaction.price,
        commission: transaction.commission,
        description: transaction.description,
        counterparty: transaction.counterparty,
      })),
      valuations: valuations.map((valuation) => ({
        date: valuation.date,
        account: accountId(valuation.account),
        total: valuation.total,
        cash: valuation.cash,
        currency: valuation.currency,
        source: valuation.source,
      })),
      prices,
    };
  }, [portfolio.baseCurrency, accounts, lots, instruments, transactions, valuations, prices]);

  const layout = useMemo(() => dashboardLayout(portfolio.dashboard?.cells), [portfolio.dashboard?.cells]);
  const handleLayoutChange = useCallback(
    (next: BoardLayout) => {
      Obj.update(subject, (subject) => {
        subject.dashboard = { cells: { ...next.items } };
      });
    },
    [subject],
  );

  const [view, setView] = useState<DashboardView>(DEFAULT_VIEW);
  const model = useMemo(() => buildDashboard(input, view), [input, view]);

  const [privacy, setPrivacy] = usePrivacyMode();
  const [displayCurrency, setDisplayCurrency] = usePreference(CURRENCY_KEY, '');

  const { invokePromise } = Hooks.useOperationInvoker();
  const handleHoldingClick = useCallback(
    (row: HoldingRow) => {
      const instrument = instruments.find((candidate) => candidate.id === row.instrument);
      if (instrument) {
        void invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(instrument)] });
      }
    },
    [instruments, invokePromise],
  );

  const { graph } = ToolkitHooks.useAppGraph();
  const runAction = GraphHooks.useActionRunner();
  const menuActions = useMenuBuilder(
    (get) =>
      MenuBuilder.make()
        .root({ label: ['portfolio-toolbar.menu', { ns: FinanceNamespace.key }] })
        .subgraph(graphActions(graph, get, id, { filter: isToolbarAction }))
        .build(),
    [graph, id],
  );

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...menuActions} onAction={runAction} attendableId={id} />
      </Panel.Header>
      <Panel.Body>
        <PortfolioDashboard
          model={model}
          layout={layout}
          onLayoutChange={handleLayoutChange}
          view={view}
          onViewChange={setView}
          privacy={privacy}
          onPrivacyChange={setPrivacy}
          displayCurrency={displayCurrency || undefined}
          onDisplayCurrencyChange={setDisplayCurrency}
          onHoldingClick={handleHoldingClick}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

PortfolioArticle.displayName = 'PortfolioArticle';
