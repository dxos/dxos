//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import { Annotation, Filter, Obj } from '@dxos/echo';

import * as Trace from './Trace.ts';

/**
 * What a run does at its limit: `warn` lets the call through and flags it, `ask` pauses for a person, and `block`
 * fails the call — the one an unattended run takes, with nobody to ask.
 */
export const Policy = Schema.Literals(['warn', 'ask', 'block']);
export type Policy = Schema.Schema.Type<typeof Policy>;

/** What a subject may spend; what it has spent is derived from cost records, never stored. */
export const Budget = Schema.Struct({
  limitUsd: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  policy: Schema.optional(Policy),
});
export interface Budget extends Schema.Schema.Type<typeof Budget> {}

export const DEFAULT_POLICY: Policy = 'ask';

/**
 * The budget as an aspect of any ECHO object — a task, a session, a routine — stored in its meta, so no type grows a
 * field for it and `Filter.annotation` finds every budget in a space.
 */
export const BudgetAnnotation = Annotation.make({ id: 'org.dxos.annotation.budget', schema: Budget });

/** The subject's budget, if it has one. */
export const get = (subject: Obj.Unknown | Obj.Snapshot): Option.Option<Budget> =>
  Annotation.get(subject, BudgetAnnotation);

/** Sets the subject's budget, or removes it with `undefined`. */
export const set = (subject: Obj.Unknown, budget: Budget | undefined): void => {
  Obj.update(subject, (subject) => {
    if (budget === undefined) {
      delete Obj.getMeta(subject).annotations[BudgetAnnotation.key];
    } else {
      Annotation.set(subject, BudgetAnnotation, budget);
    }
  });
};

/** The subject's budget as an atom, firing only when the budget changes. */
export const atom = (subject: Obj.Unknown): Atom.Atom<Option.Option<Budget>> =>
  Annotation.atom(subject, BudgetAnnotation);

/** Matches every object that carries a budget. */
export const filter = (): Filter.Any => Filter.annotation(BudgetAnnotation);

//
// Cost records.
//

/**
 * One priced service call, attributed when it was made: to the session or routine that ran it, and to the tasks that
 * run was working on then — the run's tasks change later, and spend must not move with them.
 */
export const CostRecord = Schema.Struct({
  service: Schema.String,
  method: Schema.String,
  costUsd: Schema.Number,
  toolCallId: Schema.optional(Schema.String),
  /** URI of the session or routine that ran the call. */
  subject: Schema.optional(Schema.String),
  /** URIs of the tasks the run was working on. */
  tasks: Schema.optional(Schema.Array(Schema.String)),
  /** Epoch milliseconds. */
  timestamp: Schema.Number,
});
export interface CostRecord extends Schema.Schema.Type<typeof CostRecord> {}

export type Attribution = Pick<CostRecord, 'subject' | 'tasks'>;

/** The cost records among a run's trace events, attributed to the run. */
export const fromTrace = (events: Iterable<Trace.Event>, attribution: Attribution = {}): CostRecord[] => {
  const records: CostRecord[] = [];
  for (const event of events) {
    if (Trace.isOfType(Trace.ServiceCall, event)) {
      const { service, method, costUsd, toolCallId, end } = event.data;
      records.push({ service, method, costUsd, toolCallId, timestamp: end, ...attribution });
    }
  }
  return records;
};

/** Spend on one service method, as a tool row's breakdown lists it. */
export type Line = {
  readonly service: string;
  readonly method: string;
  readonly calls: number;
  readonly costUsd: number;
};

/** The records grouped by service and method, costliest first. */
export const lines = (records: Iterable<CostRecord>): Line[] => {
  const byKey = new Map<string, Line>();
  for (const { service, method, costUsd } of records) {
    const key = `${service}\u0000${method}`;
    const line = byKey.get(key) ?? { service, method, calls: 0, costUsd: 0 };
    byKey.set(key, { ...line, calls: line.calls + 1, costUsd: line.costUsd + costUsd });
  }
  return [...byKey.values()].sort((a, b) => b.costUsd - a.costUsd);
};

export const total = (records: Iterable<CostRecord>): number => {
  let sum = 0;
  for (const { costUsd } of records) {
    sum += costUsd;
  }
  return sum;
};

/** The records a tool call's code made. */
export const forToolCall = (records: Iterable<CostRecord>, toolCallId: string): CostRecord[] =>
  [...records].filter((record) => record.toolCallId === toolCallId);

/**
 * The records charged to a subject: those its own runs made, and — for a task — those of every run working on it,
 * which is how a task's budget covers the sessions and processes it delegates to.
 */
export const forSubject = (records: Iterable<CostRecord>, subject: Obj.Unknown | string): CostRecord[] => {
  const uri = typeof subject === 'string' ? subject : Obj.getURI(subject);
  return [...records].filter((record) => record.subject === uri || (record.tasks?.includes(uri) ?? false));
};

/** What a subject has spent. */
export const spent = (records: Iterable<CostRecord>, subject: Obj.Unknown | string): number =>
  total(forSubject(records, subject));

//
// Status.
//

/** Share of the limit past which a budget reads as nearly spent. */
export const WARNING_RATIO = 0.8;

export type Level = 'unbudgeted' | 'ok' | 'warning' | 'exceeded';

export type Status = {
  readonly spentUsd: number;
  readonly limitUsd?: number;
  /** Spent over limit; absent with no limit, and `Infinity` against a zero limit with spend. */
  readonly ratio?: number;
  readonly level: Level;
};

/** Where spend stands against a budget. */
export const status = (budget: Budget | undefined, spentUsd: number): Status => {
  if (budget === undefined) {
    return { spentUsd, level: 'unbudgeted' };
  }
  const { limitUsd } = budget;
  const ratio = limitUsd > 0 ? spentUsd / limitUsd : spentUsd > 0 ? Infinity : 0;
  const level = ratio >= 1 && spentUsd > 0 ? 'exceeded' : ratio >= WARNING_RATIO ? 'warning' : 'ok';
  return { spentUsd, limitUsd, ratio, level };
};

/**
 * Whether a call quoted at `costUsd` may run under the budget, and if not what the policy says to do — the check a
 * metering broker makes before it dispatches a priced call.
 */
export const admit = (budget: Budget | undefined, spentUsd: number, costUsd: number): 'allow' | Policy => {
  if (budget === undefined || spentUsd + costUsd <= budget.limitUsd) {
    return 'allow';
  }
  return budget.policy ?? DEFAULT_POLICY;
};
