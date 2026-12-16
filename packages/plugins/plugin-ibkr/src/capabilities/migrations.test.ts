//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Feed, Filter, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as Finance from '@dxos/plugin-finance/Finance';

import { IbkrOperation } from '#types';

import { IBKR_CONNECTOR_ID } from '../constants.ts';
import * as IbkrLegacy from '../types/IbkrLegacy.ts';
import { instrumentToFinance, lotToFinance, portfolioToFinance } from './migrations.ts';

describe('IBKR migrations', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('legacy portfolios, instruments and lots become finance objects with the same ids', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([
      Feed.Feed,
      Trigger.Trigger,
      Operation.PersistentOperation,
      IbkrLegacy.Portfolio,
      IbkrLegacy.Instrument,
      IbkrLegacy.Lot,
      Finance.Portfolio,
      Finance.Instrument,
      Finance.Lot,
    ]);

    const portfolio = db.add(IbkrLegacy.makePortfolio({ name: 'Brokerage' }));
    const instrument = db.add(
      Obj.make(IbkrLegacy.Instrument, {
        [Obj.Meta]: { keys: [{ source: 'ticker/NASDAQ', id: 'ACME' }] },
        name: 'ACME Corp',
        symbol: 'ACME',
        exchange: 'NASDAQ',
        assetClass: 'stock',
      }),
    );
    const lot = db.add(
      Obj.make(IbkrLegacy.Lot, {
        [Obj.Meta]: { keys: [{ source: 'interactivebrokers.com', id: 'open/ACME/20240115/10' }] },
        [Obj.Parent]: portfolio,
        portfolio: Ref.make(portfolio),
        instrument: Ref.make(instrument),
        symbol: 'ACME',
        quantity: 10,
        acquired: '20240115',
        costBasis: 1500,
        currency: 'USD',
      }),
    );
    // The legacy daily sync: a trigger with no input, parented to the portfolio.
    const operation = db.add(Operation.serialize(IbkrOperation.SyncPortfolioReport));
    Obj.setParent(operation, portfolio);
    const trigger = db.add(
      Trigger.make({
        [Obj.Parent]: portfolio,
        enabled: true,
        spec: Trigger.specTimer('0 6 * * *'),
        runnable: Ref.make(operation),
      }),
    );
    await db.flush();

    await db.runMigrations([portfolioToFinance, instrumentToFinance, lotToFinance]);

    const [migratedPortfolio] = await db.query(Filter.type(Finance.Portfolio)).run();
    expect(migratedPortfolio.id).toBe(portfolio.id);
    expect(Obj.getTypeURI(migratedPortfolio)?.toString()).toBe(Type.getURI(Finance.Portfolio)?.toString());
    expect(migratedPortfolio).toMatchObject({ name: 'Brokerage', connector: IBKR_CONNECTOR_ID });
    expect((await migratedPortfolio.feed?.load())?.kind).toBe(IbkrLegacy.LEGACY_FEED_KIND);

    const [migratedInstrument] = await db.query(Filter.type(Finance.Instrument)).run();
    expect(migratedInstrument.id).toBe(instrument.id);
    expect(migratedInstrument).toMatchObject({ name: 'ACME Corp', symbol: 'ACME', exchange: 'NASDAQ' });
    expect(Obj.getMeta(migratedInstrument).keys).toEqual([{ source: 'ticker/NASDAQ', id: 'ACME' }]);

    const [migratedLot] = await db.query(Filter.type(Finance.Lot)).run();
    expect(migratedLot.id).toBe(lot.id);
    expect(migratedLot).toMatchObject({ symbol: 'ACME', quantity: 10, costBasis: 1500, currency: 'USD' });
    expect((await migratedLot.portfolio?.load())?.id).toBe(portfolio.id);
    expect(Finance.isPortfolio(await migratedLot.portfolio?.load())).toBe(true);
    expect(Finance.isInstrument(await migratedLot.instrument.load())).toBe(true);
    expect(Obj.getParent(migratedLot)?.id).toBe(portfolio.id);

    // The sync trigger now names the portfolio it syncs.
    expect(trigger.input?.portfolio?.target?.id).toBe(portfolio.id);
  });
});
