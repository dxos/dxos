//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';

import * as ServiceBroker from '@dxos/compute/ServiceBroker';

/** One call an evaluation's code made to a service through the broker: the key it resolved and the method. */
export type ServiceCall = {
  readonly key: string;
  readonly method: string;
  /** The listing's own name for the service, where code found it through a list or search first. */
  readonly name?: string;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The name a listing states for its service: a registry's title, or a provider's name. */
const nameOf = (info: ServiceBroker.ServiceInfo): string | undefined => {
  const metadata = isRecord(info.metadata) ? info.metadata : {};
  const name = metadata.title ?? metadata.name;
  return typeof name === 'string' && name.length > 0 ? name : undefined;
};

/**
 * `broker`, reporting each call code makes on a service it resolves, so an evaluation can be named after the
 * services it called: a broker call is no operation, so the operations a program names do not show it.
 */
export const recordServiceCalls = (
  broker: ServiceBroker.ServiceBroker,
  onCall: (call: ServiceCall) => void,
): ServiceBroker.ServiceBroker => {
  const names = new Map<string, string>();
  const remember = (infos: readonly ServiceBroker.ServiceInfo[]) =>
    Effect.sync(() => {
      for (const info of infos) {
        const name = nameOf(info);
        if (name === undefined) {
          continue;
        }
        names.set(info.key, name);
        // A sole provider resolves under its contract's key, as the meter prices it.
        if (info.contract !== undefined && !names.has(info.contract)) {
          names.set(info.contract, name);
        }
      }
    });

  return ServiceBroker.make(
    (tag, context) =>
      Effect.gen(function* () {
        const service = yield* broker.resolve(tag, context);
        if (!isRecord(service)) {
          return service;
        }
        const wrapped = Object.fromEntries(
          Object.entries(service).map(([method, member]) => [
            method,
            typeof member === 'function'
              ? (payload: unknown) => {
                  const name = names.get(tag.key);
                  onCall({ key: tag.key, method, ...(name !== undefined ? { name } : {}) });
                  return member(payload);
                }
              : member,
          ]),
        );
        return yield* Effect.fromOption(
          Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, wrapped]])), tag),
        ).pipe(Effect.mapError(() => new ServiceBroker.ServiceNotAvailableError(tag.key)));
      }),
    {
      services: { get: broker.services.get.pipe(Effect.tap(remember)), changes: broker.services.changes },
      search: (request, context) =>
        broker.search(request, context).pipe(Effect.tap((result) => remember(result.services))),
    },
  );
};

/** The services an evaluation called, by name, each once and in the order first called. */
export const calledServices = (calls: readonly ServiceCall[]): string[] => [
  ...new Set(calls.map(({ key, name }) => name ?? key)),
];
