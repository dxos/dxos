//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Budget from '@dxos/compute/Budget';
import { Obj } from '@dxos/echo';

import { BudgetCapabilities } from '#types';

import { type BudgetState as State, budgetState, toolCallLines } from '../ledger.ts';

const ID_SEPARATOR = '\u0000';

const NO_RECORDS: Atom.Atom<readonly Budget.CostRecord[]> = Atom.make<readonly Budget.CostRecord[]>([]);

/** The cost records of the subject's space; none without a subject, a stored one, or a plugin contributing a ledger. */
const useLedger = (subject: Obj.Unknown | undefined): Atom.Atom<readonly Budget.CostRecord[]> => {
  const ledger = Hooks.useOptionalCapability(BudgetCapabilities.CostLedger);
  const db = subject === undefined ? undefined : Obj.getDatabase(subject);
  return useMemo(() => (ledger === undefined || db === undefined ? NO_RECORDS : ledger(db)), [ledger, db]);
};

export type BudgetState = State & {
  onChange: (budget: Budget.Budget | undefined) => void;
};

/** A subject's budget and where its spend stands, derived in one atom from its annotation and the ledger. */
export const useBudget = (subject: Obj.Unknown): BudgetState => {
  const ledger = useLedger(subject);
  const stateAtom = useMemo(() => budgetState(subject, ledger), [subject, ledger]);
  const { budget, status } = useAtomValue(stateAtom);
  const onChange = useCallback((next: Budget.Budget | undefined) => Budget.set(subject, next), [subject]);
  return { budget, status, onChange };
};

/** The per-service lines of what some tool calls of the subject's conversation spent. */
export const useToolCallCost = (toolCallIds: readonly string[], subject?: Obj.Unknown): readonly Budget.Line[] => {
  const ledger = useLedger(subject);
  // Keyed by the ids' content: a host builds a fresh array on every render.
  const key = toolCallIds.join(ID_SEPARATOR);
  const linesAtom = useMemo(() => toolCallLines(ledger, key.split(ID_SEPARATOR)), [ledger, key]);
  return useAtomValue(linesAtom);
};
