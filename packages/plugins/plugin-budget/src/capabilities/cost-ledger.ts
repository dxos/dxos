//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';

import { BudgetCapabilities } from '#types';

import { traceLedger } from '../ledger.ts';

/** The client's cost ledger: each space's priced service calls, read from its trace feeds. */
export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(BudgetCapabilities.CostLedger, traceLedger)),
);
