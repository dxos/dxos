//
// Copyright 2026 DXOS.org
//

import { IBKR_PORTFOLIO_ENTRY } from './constants.ts';
import { IbkrNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [IBKR_PORTFOLIO_ENTRY]: {
        'typename.label': 'Interactive Brokers',
      },
      [IbkrNamespace.key]: {
        'plugin.name': 'Interactive Brokers',
        'sync.label': 'Sync',
        'import.label': 'Import report XML',
        'import-error.label': 'Import failed',
        'sync-error.label': 'Sync failed',
        'daily-sync.label': 'Daily sync',
        'reports.companion.label': 'Reports',
        'reports.empty.label': 'No reports yet',
        'positions.heading': 'Open positions ({{count}})',
        'trades.heading': 'Trades ({{count}})',
        'cash.heading': 'Cash',
        'position.symbol.label': 'Symbol',
        'position.quantity.label': 'Qty',
        'position.mark-price.label': 'Mark price',
        'position.cost-basis.label': 'Cost basis',
        'position.value.label': 'Value',
        'position.pnl.label': 'P&L',
        'position.currency.label': 'CCY',
        'trade.date.label': 'Date',
        'trade.symbol.label': 'Symbol',
        'trade.side.label': 'Side',
        'trade.side.buy.label': 'BUY',
        'trade.side.sell.label': 'SELL',
        'trade.quantity.label': 'Qty',
        'trade.price.label': 'Price',
        'cash.currency.label': 'Currency',
        'cash.ending-cash.label': 'Ending cash',
        'open-lots.heading': 'Open lots ({{count}})',
        'lot.symbol.label': 'Symbol',
        'lot.acquired.label': 'Acquired',
        'lot.quantity.label': 'Qty',
        'lot.cost-basis.label': 'Cost basis',
        'lot.value.label': 'Value',
        'lot.pnl.label': 'Unrealized',
        'lot.currency.label': 'CCY',
        'realized.heading': 'Realized gains ({{count}})',
        'realized.symbol.label': 'Symbol',
        'realized.acquired.label': 'Acquired',
        'realized.sold.label': 'Sold',
        'realized.quantity.label': 'Qty',
        'realized.proceeds.label': 'Proceeds',
        'realized.cost-basis.label': 'Cost basis',
        'realized.gain.label': 'Gain/Loss',
        'realized.term.label': 'Term',
        'realized.currency.label': 'CCY',
        'term.long.label': 'Long',
        'term.short.label': 'Short',
        'copy-xml.label': 'Copy raw XML',
      },
    },
  },
];
