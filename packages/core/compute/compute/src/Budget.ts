//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import { Annotation, Filter, Obj } from '@dxos/echo';

import * as ServiceBroker from './ServiceBroker.ts';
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
      const { service, method, costUsd, toolCallId, subject, end } = event.data;
      // The subject the call recorded wins: it is the session that ran it, whoever reads the trace now.
      records.push({
        service,
        method,
        costUsd,
        toolCallId,
        timestamp: end,
        ...attribution,
        subject: subject ?? attribution.subject,
      });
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
// Pricing.
//

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** Fields in which a call's own answer states what it cost, in USD (a clip's `cost`, an Apify run's `usageTotalUsd`). */
const REPORTED_COST_FIELDS = ['costUsd', 'usageTotalUsd', 'cost'] as const;

/** What the call says it cost, when its answer says so. */
const reportedCost = (result: unknown): number | undefined => {
  if (!isRecord(result)) {
    return undefined;
  }
  for (const field of REPORTED_COST_FIELDS) {
    const cost = numberOf(result[field]);
    if (cost !== undefined) {
      return cost;
    }
  }
  return undefined;
};

/**
 * What one call that answered cost, in USD: what the answer itself reports when it does, else the listing's price
 * times the units the call used — seconds for a per-second price (`pricePerSecond`, or `pricing.perSecond`), items for
 * a per-result one (an Apify actor's `pricing`, plus its start fee), and one call for a flat `priceUsd` or
 * `pricing.perCall`. Zero for a listing that states no price.
 */
export const priceOf = (metadata: unknown, payload: unknown, result: unknown): number => {
  const reported = reportedCost(result);
  if (reported !== undefined) {
    return reported;
  }
  if (!isRecord(metadata)) {
    return 0;
  }
  const pricing = isRecord(metadata.pricing) ? metadata.pricing : {};
  const perSecond = numberOf(metadata.pricePerSecond) ?? numberOf(pricing.perSecond);
  if (perSecond !== undefined) {
    const seconds =
      (isRecord(result) ? numberOf(result.duration) : undefined) ??
      (isRecord(payload) ? numberOf(payload.duration) : undefined) ??
      0;
    return perSecond * seconds;
  }
  const perCall = numberOf(metadata.priceUsd) ?? numberOf(pricing.perCall);
  if (perCall !== undefined) {
    return perCall;
  }
  if (pricing.free === true) {
    return 0;
  }
  const perResult = numberOf(pricing.perResultUsd) ?? numberOf(pricing.primaryEventUsd);
  if (perResult === undefined) {
    return 0;
  }
  const items = Array.isArray(result) ? result.length : 1;
  return (numberOf(pricing.startUsd) ?? 0) + perResult * items;
};

export type MeterOptions = {
  /** The trace of the process the calls are made in, which is where its caller reads them back. */
  readonly writer: Trace.Writer;
  /** The tool call whose code makes the calls. */
  readonly toolCallId?: string;
  /** URI of the session the calls are made for. */
  readonly subject?: string;
};

/**
 * Where a provider states what the call it is answering cost, when its answer cannot carry it: an actor's results are a
 * plain list, and what the run used is read from the provider afterwards.
 */
export class CostReport extends Context.Service<CostReport, { readonly report: (usd: number) => void }>()(
  '@dxos/compute/Budget/CostReport',
) {}

/** States what the call being answered cost, in USD, for the meter around it; nothing happens when no meter is. */
export const reportCost = (usd: number): Effect.Effect<void> =>
  Effect.serviceOption(CostReport).pipe(Effect.map(Option.map((cell) => cell.report(usd))), Effect.asVoid);

/** `value` as the service `tag` names, found by its key; the tag's own type is what the caller asked for. */
const asService = <I, S>(
  tag: Context.Key<I, S>,
  value: unknown,
): Effect.Effect<S, ServiceBroker.ServiceNotAvailableError> =>
  Effect.fromOption(Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, value]])), tag)).pipe(
    Effect.mapError(() => new ServiceBroker.ServiceNotAvailableError(tag.key)),
  );

/**
 * The broker `broker` is, writing a priced {@link Trace.ServiceCall} for every call that answers through a listed
 * service it resolves. A call is priced by the listing its key was found under, which the broker keeps from every list
 * and search that passes through it: code reaches a registry's service only by finding its listing first. A cost the
 * provider states with {@link reportCost} while it answers takes precedence, and records a call with no listing too.
 */
export const meter = (broker: ServiceBroker.ServiceBroker, options: MeterOptions): ServiceBroker.ServiceBroker => {
  const listings = new Map<string, ServiceBroker.ServiceInfo>();
  const remember = (infos: readonly ServiceBroker.ServiceInfo[]) =>
    Effect.sync(() => {
      for (const info of infos) {
        listings.set(info.key, info);
        // A sole provider resolves under its contract's key, so it is priced by its own listing there too.
        if (info.contract !== undefined && !listings.has(info.contract)) {
          listings.set(info.contract, info);
        }
      }
    });

  const record = (service: string, method: string, start: number, costUsd: number) =>
    Effect.gen(function* () {
      const thread = yield* Trace.CurrentThread;
      options.writer.write(
        Trace.ServiceCall,
        {
          service,
          method,
          ...(options.toolCallId !== undefined ? { toolCallId: options.toolCallId } : {}),
          ...(options.subject !== undefined ? { subject: options.subject } : {}),
          costUsd,
          start,
          end: Date.now(),
        },
        thread === undefined ? undefined : { thread },
      );
    });

  const wrapMethod =
    (key: string, method: string, call: (...args: unknown[]) => unknown) =>
    // A service of the runtime may take more than a payload, such as the options a language model is resolved with.
    (...args: unknown[]): unknown => {
      const start = Date.now();
      const result = call(...args);
      if (!Effect.isEffect(result)) {
        return result;
      }
      let reported: number | undefined;
      return result.pipe(
        Effect.provideService(CostReport, {
          report: (usd) => {
            reported = (reported ?? 0) + usd;
          },
        }),
        Effect.tap((value) => {
          const listing = listings.get(key);
          // A service reached without a listing is the runtime's own (credentials, storage), not one that is bought.
          if (reported === undefined && listing === undefined) {
            return Effect.void;
          }
          return record(key, method, start, reported ?? priceOf(listing?.metadata, args[0], value));
        }),
      );
    };

  return ServiceBroker.make(
    (tag, context) =>
      Effect.gen(function* () {
        const service = yield* broker.resolve(tag, context);
        if (!isRecord(service)) {
          return service;
        }
        const wrapped = Object.fromEntries(
          Object.entries(service).map(([name, member]) => [
            name,
            typeof member === 'function' ? wrapMethod(tag.key, name, (...args) => member(...args)) : member,
          ]),
        );
        return yield* asService(tag, wrapped);
      }),
    {
      services: { get: broker.services.get.pipe(Effect.tap(remember)), changes: broker.services.changes },
      search: (request, context) =>
        broker.search(request, context).pipe(Effect.tap((result) => remember(result.services))),
    },
  );
};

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
