//
// Copyright 2026 DXOS.org
//

import { pipe } from 'effect/Function';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import { FeedTraceSink } from '@dxos/compute-runtime';
import * as Budget from '@dxos/compute/Budget';
import * as Trace from '@dxos/compute/Trace';
import { type Database, Filter, Obj, Order, Query, Ref } from '@dxos/echo';

/**
 * Newest trace messages spend is read from: the feed only grows, and a live reader of all of it re-reads the whole
 * feed on every append.
 */
export const TRACE_MESSAGE_WINDOW = 5_000;

/** The cost records among trace messages: each priced service call, attributed as it was made. */
export const costRecords = (messages: Iterable<Trace.Message>): Budget.CostRecord[] =>
  Budget.fromTrace([...messages].flatMap((message) => message.events));

/**
 * A space's cost records, read from its trace feeds, where the broker writes a priced `Trace.ServiceCall` for every
 * call an agent's code makes. One atom per database, shared by every aspect that reads it.
 */
export const traceLedger = Atom.family((db: Database.Database): Atom.Atom<readonly Budget.CostRecord[]> =>
  pipe(
    db.query(FeedTraceSink.query).atom,
    Atom.map(
      (feeds) =>
        // Every trace feed: writers race on creating it, so a space may hold several.
        db.query(
          feeds.length > 0
            ? Query.type(Trace.Message)
                .options({ priority: 'low' })
                .from([...feeds])
                .orderBy(Order.natural('desc'))
                .limit(TRACE_MESSAGE_WINDOW)
            : Query.select(Filter.nothing()),
        ).atom,
    ),
    (messages) => Atom.make((get) => costRecords(get(get(messages)))),
  ),
);

export type BudgetState = {
  budget?: Budget.Budget;
  status: Budget.Status;
};

/**
 * The URIs a subject's spend is recorded under: its own, and its feed's, which an operation invoked for a chat names
 * as the session it works for.
 */
const subjectUris = (subject: Obj.Unknown): readonly string[] => {
  const feed = 'feed' in subject ? subject.feed : undefined;
  const target = Ref.isRef(feed) ? feed.target : undefined;
  return target === undefined ? [Obj.getURI(subject)] : [Obj.getURI(subject), Obj.getURI(target)];
};

/** A subject's budget and where its spend stands, from its annotation and the ledger. */
export const budgetState = (
  subject: Obj.Unknown,
  ledger: Atom.Atom<readonly Budget.CostRecord[]>,
): Atom.Atom<BudgetState> =>
  Atom.make((get) => {
    const budget = Option.getOrUndefined(get(Budget.atom(subject)));
    const records = get(ledger);
    const spent = subjectUris(subject).reduce((sum, uri) => sum + Budget.spent(records, uri), 0);
    return { budget, status: Budget.status(budget, spent) };
  });

/** The per-service lines of what a set of tool calls spent: one call's row, or a whole run's header. */
export const toolCallLines = (
  ledger: Atom.Atom<readonly Budget.CostRecord[]>,
  toolCallIds: readonly string[],
): Atom.Atom<readonly Budget.Line[]> =>
  Atom.make((get) => {
    const ids = new Set(toolCallIds);
    return Budget.lines(get(ledger).filter((record) => record.toolCallId !== undefined && ids.has(record.toolCallId)));
  });
