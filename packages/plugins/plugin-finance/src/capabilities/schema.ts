//
// Copyright 2026 DXOS.org
//

import { Feed } from '@dxos/echo';
import * as Subscription from '@dxos/plugin-magazine/Subscription';

import { Finance } from '#types';

/**
 * Schemas this plugin registers: the finance model, plus the research feeds' items (magazine posts and the structured
 * observations).
 */
export default [
  Feed.Feed,
  Finance.Account,
  Finance.Instrument,
  Finance.Lot,
  Finance.Observation,
  Finance.Portfolio,
  Finance.Transaction,
  Finance.Valuation,
  Subscription.Post,
];
