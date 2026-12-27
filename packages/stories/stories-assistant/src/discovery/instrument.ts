//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import type { Sandbox } from '@dxos/agent-code-mode';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';

import { type Recorder } from './recorder.ts';
import { type Artifact, type ServiceListing } from './types.ts';

/** The registry id the demo files the app's own services under: those its enabled plugins provide. */
export const COMPOSER_REGISTRY = 'composer';

/** One call that answered, with what it was asked and what came back, for a story to make artifacts from. */
export type AnsweredCall = {
  readonly id: string;
  readonly info: ServiceBroker.ServiceInfo;
  readonly method: string;
  readonly payload: unknown;
  readonly result: unknown;
};

export type InstrumentOptions = {
  readonly recorder: Recorder;
  /** What a call that answered produced, shown beside the chat. */
  readonly artifacts?: (call: AnsweredCall) => readonly Artifact[];
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const stringOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

const metadataOf = (info: ServiceBroker.ServiceInfo): Readonly<Record<string, unknown>> =>
  isRecord(info.metadata) ? info.metadata : {};

/** The registry a listing came from: the `source` a registry stamps on it, else the app's own. */
export const registryOf = (info: ServiceBroker.ServiceInfo): string =>
  stringOf(metadataOf(info).source) ?? COMPOSER_REGISTRY;

/** What a call costs, in the listing's own terms, as one short phrase; absent for a free service. */
export const pricingOf = (info: ServiceBroker.ServiceInfo): string | undefined => {
  const metadata = metadataOf(info);
  const perSecond = numberOf(metadata.pricePerSecond);
  if (perSecond !== undefined) {
    return `$${perSecond} / s`;
  }
  const pricing = isRecord(metadata.pricing) ? metadata.pricing : undefined;
  const perEvent = numberOf(pricing?.primaryEventUsd);
  if (pricing?.free === false && perEvent !== undefined) {
    return `$${perEvent} / ${stringOf(pricing.primaryEvent) ?? 'event'}`;
  }
  return undefined;
};

/**
 * What a call that answered cost, from the listing's pricing: the price per second times the seconds a video
 * generator made, or the price per event times the items an actor returned; nothing for a free service.
 */
export const costOf = (info: ServiceBroker.ServiceInfo, payload: unknown, result: unknown): number => {
  const metadata = metadataOf(info);
  const perSecond = numberOf(metadata.pricePerSecond);
  if (perSecond !== undefined) {
    const seconds =
      (isRecord(result) ? numberOf(result.duration) : undefined) ??
      (isRecord(payload) ? numberOf(payload.duration) : undefined) ??
      0;
    return perSecond * seconds;
  }
  const pricing = isRecord(metadata.pricing) ? metadata.pricing : undefined;
  const perEvent = numberOf(pricing?.primaryEventUsd);
  if (pricing?.free === false && perEvent !== undefined) {
    return (numberOf(pricing.startUsd) ?? 0) + perEvent * (Array.isArray(result) ? result.length : 1);
  }
  return 0;
};

/** A listing as its card shows it. */
export const toListing = (info: ServiceBroker.ServiceInfo): ServiceListing => {
  const metadata = metadataOf(info);
  const auth = stringOf(metadata.auth);
  const pricing = pricingOf(info);
  return {
    key: info.key,
    registry: registryOf(info),
    title: stringOf(metadata.title) ?? stringOf(metadata.name) ?? info.id,
    methods: [...info.methods],
    ...(pricing !== undefined ? { pricing } : {}),
    auth: auth === undefined || auth === 'none' ? 'none' : 'token',
  };
};

/** The message of a failure, as one line. */
const messageOf = (error: unknown): string => {
  const text = error instanceof Error ? error.message : isRecord(error) ? stringOf(error.message) : undefined;
  return (text || String(error)).split('\n')[0];
};

/** `value` as the service `tag` names, found by its key; the tag's own type is what the caller asked for. */
const asService = <I, S>(tag: Context.Key<I, S>, value: unknown) =>
  Effect.fromOption(Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, value]])), tag)).pipe(
    Effect.mapError(() => new ServiceBroker.ServiceNotAvailableError(tag.key)),
  );

/**
 * The broker one script reaches, recording what it does: each service it resolves becomes a card, and each method call
 * a pill under the script, pending until it answers or fails. Every listing a search or a list returns is kept, so a
 * resolved service is shown as its registry listed it.
 */
const instrumentBroker = (
  broker: ServiceBroker.ServiceBroker,
  scriptId: string,
  listings: Map<string, ServiceBroker.ServiceInfo>,
  { recorder, artifacts }: InstrumentOptions,
): ServiceBroker.ServiceBroker => {
  const remember = (infos: readonly ServiceBroker.ServiceInfo[]) =>
    Effect.sync(() => infos.forEach((info) => listings.set(info.key, info)));

  const wrapMethod =
    (info: ServiceBroker.ServiceInfo, method: string, call: (...args: unknown[]) => unknown) =>
    (payload: unknown): unknown => {
      const result: unknown = call(payload);
      if (!Effect.isEffect(result)) {
        return result;
      }
      const id = recorder.nextId('c');
      recorder.emit({ type: 'call-started', id, scriptId, key: info.key, method });
      return result.pipe(
        Effect.tap((value) =>
          Effect.sync(() => {
            recorder.emit({ type: 'call-finished', id, costUsd: costOf(info, payload, value) });
            for (const artifact of artifacts?.({ id, info, method, payload, result: value }) ?? []) {
              recorder.emit({ type: 'artifact-produced', artifact });
            }
          }),
        ),
        Effect.tapError((error) =>
          Effect.sync(() => recorder.emit({ type: 'call-finished', id, costUsd: 0, error: messageOf(error) })),
        ),
      );
    };

  return ServiceBroker.make(
    (tag, context) =>
      Effect.gen(function* () {
        const service = yield* broker.resolve(tag, context);
        const info = listings.get(tag.key);
        if (info === undefined || !isRecord(service)) {
          return service;
        }
        recorder.emit({ type: 'service-discovered', service: toListing(info) });
        const wrapped = Object.fromEntries(
          Object.entries(service).map(([name, member]) => [
            name,
            typeof member === 'function' ? wrapMethod(info, name, (...args) => member(...args)) : member,
          ]),
        );
        return yield* asService(tag, wrapped);
      }),
    {
      services: {
        get: broker.services.get.pipe(Effect.tap(remember)),
        changes: broker.services.changes,
      },
      search: (request, context) =>
        broker.search(request, context).pipe(Effect.tap((result) => remember(result.services))),
    },
  );
};

/** Splits off the dialect's wrapper, so a card shows the program the model wrote. */
const unwrap = (wrap: (code: string) => string, code: string): string => {
  const marker = '\u0000';
  const [prefix, suffix] = wrap(marker).split(marker);
  return prefix !== undefined && suffix !== undefined && code.startsWith(prefix) && code.endsWith(suffix)
    ? code.slice(prefix.length, code.length - suffix.length)
    : code;
};

/** A program's title: its leading `//` comment, else its first line. */
const titleOf = (source: string): string => {
  const [first = ''] = source.trim().split('\n');
  return first.replace(/^\/\/\s*/, '').trim() || 'Script';
};

/**
 * A sandbox that records every program it runs as a script: its source, each line it prints, how it ends, and every
 * service call it makes through the process's broker, attributed to it.
 */
export const instrumentSandbox = (sandbox: Sandbox.Sandbox, options: InstrumentOptions): Sandbox.Sandbox => {
  const listings = new Map<string, ServiceBroker.ServiceInfo>();
  return {
    ...sandbox,
    evaluate: (params) =>
      Effect.suspend(() => {
        const { recorder } = options;
        const id = recorder.nextId('s');
        const source = unwrap(params.dialect.wrap, params.code);
        recorder.emit({ type: 'script-started', id, title: titleOf(source), source });
        const runtime = Option.match(Context.getOption(params.context.runtime, ServiceBroker.ServiceBroker), {
          onNone: () => params.context.runtime,
          onSome: (broker) =>
            Context.add(
              params.context.runtime,
              ServiceBroker.ServiceBroker,
              instrumentBroker(broker, id, listings, options),
            ),
        });
        return sandbox
          .evaluate({
            ...params,
            context: {
              ...params.context,
              runtime,
              print: (...values) => {
                params.context.print(...values);
                recorder.emit({ type: 'script-output', id, line: values.map(String).join(' ') });
              },
            },
          })
          .pipe(
            Effect.tap(() => Effect.sync(() => recorder.emit({ type: 'script-finished', id, status: 'done' }))),
            Effect.tapError((error) =>
              Effect.sync(() =>
                recorder.emit({ type: 'script-finished', id, status: 'failed', error: messageOf(error) }),
              ),
            ),
          );
      }),
  };
};
