//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import { useCallback, useEffect, useMemo, useState } from 'react';

import * as Credential from '@dxos/compute/Credential';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import { type SpaceId } from '@dxos/keys';

import { RECOMMENDED_KEYS } from '../recommended.ts';
import {
  COMPOSER_REGISTRY_ID,
  type CredentialState,
  type RegistryRow,
  type ServicesTab,
  type VisibleServices,
  credentialSourceOf,
  visibleServices,
} from '../services.ts';

/** A contributed registry and the enabled plugin that contributed it. */
export type RegistrySource = {
  readonly registry: ServiceRegistry.ServiceRegistry;
  readonly plugin?: { readonly name: string; readonly icon?: string; readonly hue?: string };
};

/** The row of the app's own providers, for a broker that lists them. */
export type ComposerSource = {
  readonly name: string;
  readonly site: string;
  readonly icon: string;
  readonly hue?: string;
};

/** Runs `effect` while the component is mounted and its inputs hold, interrupting it when either changes. */
const useFork = (effect: Effect.Effect<unknown> | undefined) => {
  useEffect(() => {
    if (!effect) {
      return;
    }
    const fiber = Effect.runFork(effect);
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [effect]);
};

type Sized = { readonly count?: number; readonly exact?: boolean; readonly error?: string };

/**
 * One row per contributed registry, sized as each states it, then the Composer Plugin Registry sized live by what the
 * broker lists.
 */
export const useRegistryRows = ({
  sources,
  broker,
  composer,
}: {
  sources: readonly RegistrySource[];
  broker?: ServiceBroker.ServiceBroker;
  composer: ComposerSource;
}): RegistryRow[] => {
  const [sizes, setSizes] = useState<Readonly<Record<string, Sized>>>({});
  const [listed, setListed] = useState<number>();

  const sizing = useMemo(
    () =>
      Effect.forEach(
        sources,
        ({ registry }) =>
          ServiceRegistry.sizeOf(registry).pipe(
            Effect.match({
              onFailure: (error): Sized => ({ error: error.message }),
              onSuccess: (size): Sized => (size ? { count: size.count, exact: size.exact } : {}),
            }),
            Effect.tap((sized) => Effect.sync(() => setSizes((current) => ({ ...current, [registry.id]: sized })))),
          ),
        { concurrency: 'unbounded', discard: true },
      ),
    [sources],
  );
  useFork(sizing);

  const listing = useMemo(
    () => broker?.services.changes.pipe(Stream.runForEach((services) => Effect.sync(() => setListed(services.length)))),
    [broker],
  );
  useFork(listing);

  return useMemo(
    () => [
      ...sources.map(({ registry, plugin }) => ({
        id: registry.id,
        name: registry.name,
        site: registry.id,
        ...(registry.credential !== undefined ? { credential: registry.credential } : {}),
        icon: plugin?.icon ?? 'ph--books--regular',
        ...(plugin?.hue !== undefined ? { hue: plugin.hue } : {}),
        ...(plugin !== undefined ? { plugin: plugin.name } : {}),
        ...sizes[registry.id],
      })),
      ...(broker
        ? [{ id: COMPOSER_REGISTRY_ID, ...composer, ...(listed !== undefined ? { count: listed, exact: true } : {}) }]
        : []),
    ],
    [sources, sizes, broker, composer, listed],
  );
};

/**
 * What the broker lists without a search: the app's own enabled-plugin providers, which are local and free to list.
 * Absent until the broker first answers.
 */
export const useListedServices = (
  broker?: ServiceBroker.ServiceBroker,
): readonly ServiceBroker.ServiceInfo[] | undefined => {
  const [listed, setListed] = useState<readonly ServiceBroker.ServiceInfo[]>();
  const listing = useMemo(
    () => broker?.services.changes.pipe(Stream.runForEach((services) => Effect.sync(() => setListed(services)))),
    [broker],
  );
  useFork(listing);
  return listed;
};

/** How long typing must pause before a search starts, so a word is searched once rather than per letter. */
const SEARCH_DELAY = '300 millis';

export type ServiceSearch = {
  /** True while the latest text has no answer yet. */
  readonly searching: boolean;
  /** The latest answer; kept while a newer search runs, so the results do not blink. */
  readonly result?: ServiceBroker.SearchResult;
};

/** Searches every source the broker reaches for `text`, as the given space, once typing pauses. */
export const useServiceSearch = ({
  broker,
  space,
  text,
}: {
  broker?: ServiceBroker.ServiceBroker;
  space?: SpaceId;
  text: string;
}): ServiceSearch => {
  const query = text.trim();
  const [answer, setAnswer] = useState<{ readonly query: string; readonly result: ServiceBroker.SearchResult }>();

  const search = useMemo(
    () =>
      broker && query.length > 0
        ? Effect.sleep(SEARCH_DELAY).pipe(
            Effect.andThen(broker.search({ text: query }, { space })),
            Effect.tap((result) => Effect.sync(() => setAnswer({ query, result }))),
          )
        : undefined,
    [broker, space, query],
  );
  useFork(search);

  return query.length === 0 ? { searching: false } : { searching: answer?.query !== query, result: answer?.result };
};

/**
 * Whether the space holds a credential for `source`, read through the `CredentialsService` the broker provides for the
 * space: the lookup a registry makes when a call runs, so a token EDGE custodies counts too.
 */
export const useCredential = ({
  broker,
  space,
  source,
}: {
  broker?: ServiceBroker.ServiceBroker;
  space?: SpaceId;
  /** Absent when nothing needs a credential. */
  source?: string;
}): CredentialState | undefined => {
  const [found, setFound] = useState<{ readonly source: string; readonly present: boolean }>();

  const lookup = useMemo(
    () =>
      broker && space && source
        ? Effect.scoped(broker.resolve(Credential.CredentialsService, { space })).pipe(
            Effect.flatMap((credentials) => Effect.tryPromise(() => credentials.queryCredentials({ service: source }))),
            Effect.map((credentials) => credentials.some((credential) => credential.apiKey)),
            // A space whose credentials cannot be read holds none a call could use.
            Effect.orElseSucceed(() => false),
            Effect.tap((present) => Effect.sync(() => setFound({ source, present }))),
          )
        : undefined,
    [broker, space, source],
  );
  useFork(lookup);

  if (!broker || !space || !source) {
    return undefined;
  }
  return found?.source === source ? (found.present ? 'present' : 'missing') : 'checking';
};

/**
 * The listings of `keys` the broker's sources hold, in the order of `keys`, each looked up through the broker's search,
 * which reads listing metadata and calls nothing. Each appears as its source answers; a key no source lists is left
 * out. Absent until the first answer.
 */
export const useRecommendedServices = ({
  broker,
  space,
  keys,
}: {
  broker?: ServiceBroker.ServiceBroker;
  space?: SpaceId;
  keys: readonly string[];
}): readonly ServiceBroker.ServiceInfo[] | undefined => {
  const [found, setFound] = useState<{
    readonly broker: ServiceBroker.ServiceBroker;
    readonly byKey: Readonly<Record<string, readonly ServiceBroker.ServiceInfo[]>>;
  }>();

  const lookup = useMemo(
    () =>
      broker &&
      Effect.forEach(
        keys,
        (key) =>
          broker.search({ key }, { space }).pipe(
            // A contract's providers list under their own keys and name the contract beside them.
            Effect.map(({ services }) =>
              services.filter((info) => info.key === key || info.contract === key).slice(0, 1),
            ),
            Effect.tap((services) =>
              Effect.sync(() =>
                setFound((current) => ({
                  broker,
                  byKey: { ...(current?.broker === broker ? current.byKey : {}), [key]: services },
                })),
              ),
            ),
          ),
        { concurrency: 'unbounded', discard: true },
      ),
    [broker, space, keys],
  );
  useFork(lookup);

  return useMemo(() => {
    if (found?.broker !== broker || found === undefined) {
      return undefined;
    }
    const { byKey } = found;
    return keys.flatMap((key) => byKey[key] ?? []);
  }, [found, broker, keys]);
};

export type ServicesPage = {
  readonly tab: ServicesTab;
  readonly onTabChange: (tab: ServicesTab) => void;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly searching: boolean;
  readonly visible?: VisibleServices;
  readonly selected?: string;
  readonly onSelect: (key: string | undefined) => void;
  /** Whether the space holds the credential the selected listing needs. */
  readonly credential?: CredentialState;
};

/**
 * The state of the Services page over `registries`: the tab, the query and the selected listing, and what they show.
 * Typing a first word on the recommended tab moves to the all tab, since a search is for every registry.
 */
export const useServicesPage = ({
  broker,
  space,
  registries,
  initial = {},
}: {
  broker?: ServiceBroker.ServiceBroker;
  space?: SpaceId;
  registries: readonly RegistryRow[];
  initial?: { readonly tab?: ServicesTab; readonly query?: string; readonly selected?: string };
}): ServicesPage => {
  const [tab, setTab] = useState<ServicesTab>(initial.tab ?? 'recommended');
  const [query, setQuery] = useState(initial.query ?? '');
  const [selected, setSelected] = useState(initial.selected);
  const { searching, result } = useServiceSearch({ broker, space, text: query });
  const listed = useListedServices(broker);
  const recommended = useRecommendedServices({ broker, space, keys: RECOMMENDED_KEYS });
  const visible = useMemo(
    () => visibleServices({ tab, query, recommended, result, listed }, registries),
    [tab, query, recommended, result, listed, registries],
  );
  const service = visible?.services.find((candidate) => candidate.key === selected);
  const credential = useCredential({ broker, space, source: service && credentialSourceOf(service, registries) });

  const onQueryChange = useCallback(
    (next: string) => {
      if (query.trim().length === 0 && next.trim().length > 0) {
        setTab('all');
      }
      setQuery(next);
    },
    [query],
  );

  return {
    tab,
    onTabChange: setTab,
    query,
    onQueryChange,
    searching: tab === 'all' && searching,
    visible,
    selected,
    onSelect: setSelected,
    credential,
  };
};

/** Whether the space holds a credential for each of `sources`, by source, read as {@link useCredential} reads one. */
export const useCredentials = ({
  broker,
  space,
  sources,
}: {
  broker?: ServiceBroker.ServiceBroker;
  space?: SpaceId;
  sources: readonly string[];
}): Readonly<Record<string, CredentialState>> => {
  const [found, setFound] = useState<Readonly<Record<string, boolean>>>({});
  const key = sources.join('\n');

  const lookup = useMemo(
    () =>
      broker && space
        ? Effect.scoped(broker.resolve(Credential.CredentialsService, { space })).pipe(
            Effect.flatMap((credentials) =>
              Effect.forEach(
                key.split('\n').filter(Boolean),
                (source) =>
                  Effect.tryPromise(() => credentials.queryCredentials({ service: source })).pipe(
                    Effect.map((held) => held.some((credential) => credential.apiKey)),
                    // A space whose credentials cannot be read holds none a call could use.
                    Effect.orElseSucceed(() => false),
                    Effect.tap((present) =>
                      Effect.sync(() => setFound((current) => ({ ...current, [source]: present }))),
                    ),
                  ),
                { concurrency: 'unbounded', discard: true },
              ),
            ),
            Effect.ignore,
          )
        : undefined,
    [broker, space, key],
  );
  useFork(lookup);

  return useMemo(
    () =>
      Object.fromEntries(
        sources.map((source): [string, CredentialState] => [
          source,
          found[source] === undefined ? 'checking' : found[source] ? 'present' : 'missing',
        ]),
      ),
    [sources, found],
  );
};
