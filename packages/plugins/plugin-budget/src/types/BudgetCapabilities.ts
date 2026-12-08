//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import type * as Budget from '@dxos/compute/Budget';

import { BudgetNamespace } from '../namespace.ts';

/** Every cost record the client knows of; the aspects derive each subject's spend and each tool call's cost from it. */
export const CostLedger = Capability.make<Atom.Atom<readonly Budget.CostRecord[]>>()(
  `${BudgetNamespace.key}.capability.costLedger`,
);
