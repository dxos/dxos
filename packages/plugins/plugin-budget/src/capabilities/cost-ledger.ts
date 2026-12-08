//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import type * as Budget from '@dxos/compute/Budget';

import { BudgetCapabilities } from '#types';

/** The client's cost ledger: empty until the broker's service-call events are read into it. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(
      BudgetCapabilities.CostLedger,
      Atom.make<readonly Budget.CostRecord[]>([]).pipe(Atom.keepAlive),
    ),
  ),
);
