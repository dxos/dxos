//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Budget from '@dxos/compute/Budget';
import { type Obj } from '@dxos/echo';

import { BudgetCapabilities } from '#types';

const NO_RECORDS: Atom.Atom<readonly Budget.CostRecord[]> = Atom.make<readonly Budget.CostRecord[]>([]);

/** The client's cost ledger; empty until a plugin contributes one. */
const useLedger = (): Atom.Atom<readonly Budget.CostRecord[]> =>
  Hooks.useOptionalCapability(BudgetCapabilities.CostLedger) ?? NO_RECORDS;

export type BudgetState = {
  budget?: Budget.Budget;
  status: Budget.Status;
  onChange: (budget: Budget.Budget | undefined) => void;
};

/** A subject's budget and where its spend stands, derived in one atom from its annotation and the ledger. */
export const useBudget = (subject: Obj.Unknown): BudgetState => {
  const ledger = useLedger();
  const stateAtom = useMemo(
    () =>
      Atom.make((get) => {
        const budget = Option.getOrUndefined(get(Budget.atom(subject)));
        return { budget, status: Budget.status(budget, Budget.spent(get(ledger), subject)) };
      }),
    [subject, ledger],
  );
  const { budget, status } = useAtomValue(stateAtom);
  const onChange = useCallback((next: Budget.Budget | undefined) => Budget.set(subject, next), [subject]);
  return { budget, status, onChange };
};

/** The per-service lines of what one tool call spent. */
export const useToolCallCost = (toolCallId: string): readonly Budget.Line[] => {
  const ledger = useLedger();
  const linesAtom = useMemo(
    () => Atom.make((get) => Budget.lines(Budget.forToolCall(get(ledger), toolCallId))),
    [ledger, toolCallId],
  );
  return useAtomValue(linesAtom);
};
