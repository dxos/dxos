//
// Copyright 2026 DXOS.org
//

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

/** The id the app's own enabled-plugin providers are grouped under, beside the contributed registries. */
export const COMPOSER_REGISTRY_ID = 'composer';

/** One source of services, as the Services page lists it. */
export type RegistryRow = {
  readonly id: string;
  readonly name: string;
  /** Where the registry lives, or what it holds for one with no site. */
  readonly site: string;
  readonly icon: string;
  readonly hue?: string;
  /** How many services it holds; absent while unknown or for a registry that states none. */
  readonly count?: number;
  /** Whether `count` is exact rather than a lower bound. */
  readonly exact?: boolean;
  /** The enabled plugin that contributed it. */
  readonly plugin?: string;
  /** Why its size could not be read. */
  readonly error?: string;
  /** The `AccessToken` source its calls read a token from; absent for a registry that reads none. */
  readonly credential?: string;
};

/** One method of a listing, with what its listing metadata says about it. */
export type ServiceMethod = {
  readonly name: string;
  readonly summary?: string;
  readonly parameters: readonly string[];
  readonly required: readonly string[];
};

/** A listing as the page shows it, read from the metadata a registry or provider states. */
export type ServiceView = {
  readonly key: string;
  /** The id of the group it is listed under. */
  readonly registry: string;
  readonly title: string;
  readonly description?: string;
  readonly version?: string;
  readonly url?: string;
  readonly categories: readonly string[];
  readonly methods: readonly ServiceMethod[];
  /** How a call authenticates (`apiKey`, `none`, …), as the listing states it. */
  readonly auth?: string;
  /** One line on what a call costs; absent for a listing that states no price. */
  readonly price?: string;
  /** Every pricing field the listing states, as label and value. */
  readonly pricing: readonly (readonly [string, string])[];
  /** Whether it is one of the page's recommended services. */
  readonly recommended?: boolean;
};

/** The listings one source answered with, or why it could not answer. */
export type ResultGroup = {
  readonly registry: string;
  readonly name: string;
  readonly services: readonly ServiceView[];
  readonly error?: string;
};

/** Whether the space holds the credential a listing needs: still being looked up, found, or not found. */
export type CredentialState = 'checking' | 'present' | 'missing';

/** Whether a call to the listing needs a credential the space must hold. */
export const needsCredential = (service: ServiceView): boolean => service.auth !== undefined && service.auth !== 'none';

/**
 * The `AccessToken` source to check for a listing: only a registry that reads a credential when it calls has one, so a
 * listing whose upstream API wants a key the registry never reads makes no claim about the space's tokens.
 */
export const credentialSourceOf = (
  service: ServiceView,
  registries: readonly Pick<RegistryRow, 'id' | 'credential'>[],
): string | undefined =>
  needsCredential(service) ? registries.find((registry) => registry.id === service.registry)?.credential : undefined;

/** The group a listing belongs to: the registry whose id is its host, or else the Composer Plugin Registry. */
const registryOf = (info: ServiceBroker.ServiceInfo, ids: ReadonlySet<string>): string =>
  ids.has(info.host) ? info.host : COMPOSER_REGISTRY_ID;

/**
 * The search result grouped by source, in the order of `registries`: a listing belongs to the registry whose id is its
 * host, and every other listing to the Composer Plugin Registry. A source with neither listings nor an error is left
 * out; an error from a source not in `registries` gets a group named by its id.
 */
export const groupResults = (
  result: ServiceBroker.SearchResult,
  registries: readonly Pick<RegistryRow, 'id' | 'name'>[],
): ResultGroup[] => {
  const ids = new Set(registries.map((registry) => registry.id));
  const sources = [
    ...registries,
    ...result.errors
      .filter((error) => !ids.has(error.registry))
      .map((error) => ({ id: error.registry, name: error.registry })),
  ];
  return sources.flatMap(({ id, name }) => {
    const services = result.services
      .filter((info) => registryOf(info, ids) === id)
      .map((info) => toServiceView(info, id));
    const error = result.errors.find((candidate) => candidate.registry === id)?.message;
    return services.length > 0 || error !== undefined
      ? [{ registry: id, name, services, ...(error !== undefined ? { error } : {}) }]
      : [];
  });
};

/** Which services the page shows: the recommended set alone, or everything a search reaches. */
export type ServicesTab = 'recommended' | 'all';

/** A source that could not answer the last search. */
export type SourceError = {
  readonly registry: string;
  readonly name: string;
  readonly message: string;
};

/** The cards the page shows, and the sources that could not answer. */
export type VisibleServices = {
  readonly services: readonly ServiceView[];
  readonly errors: readonly SourceError[];
};

/**
 * The cards the page shows. The recommended tab shows the recommended listings the query matches; the all tab puts
 * those first, then, with no query, what the broker lists on its own (the app's own providers, local and free to
 * list), or with one, what the search found. Absent until there is something to show.
 */
export const visibleServices = (
  {
    tab,
    query,
    recommended,
    result,
    listed,
  }: {
    tab: ServicesTab;
    query: string;
    /** The recommended listings the broker found, in the order they are recommended. */
    recommended?: readonly ServiceBroker.ServiceInfo[];
    result?: ServiceBroker.SearchResult;
    listed?: readonly ServiceBroker.ServiceInfo[];
  },
  registries: readonly Pick<RegistryRow, 'id' | 'name'>[],
): VisibleServices | undefined => {
  const text = query.trim();
  const ids = new Set(registries.map((registry) => registry.id));
  const picked = recommended
    ?.map((info) => ({ ...toServiceView(info, registryOf(info, ids)), recommended: true }))
    .filter((service) =>
      ServiceRegistry.matches(text, [service.key, service.title, service.description, ...service.categories]),
    );
  if (tab === 'recommended') {
    return picked && { services: picked, errors: [] };
  }

  const others =
    text.length > 0
      ? result && groupResults(result, registries)
      : listed &&
        groupResults(
          // Only contracts: the host also lists the tags its runtime is built from, which no script calls.
          { services: listed.filter((info) => info.kind === 'contract'), errors: [] },
          registries,
        );
  if (picked === undefined && others === undefined) {
    return undefined;
  }
  const keys = new Set(picked?.map((service) => service.key));
  return {
    services: [
      ...(picked ?? []),
      ...(others ?? []).flatMap((group) => group.services).filter((service) => !keys.has(service.key)),
    ],
    errors: (others ?? []).flatMap(({ registry, name, error }) =>
      error === undefined ? [] : [{ registry, name, message: error }],
    ),
  };
};

/** A listing as the page shows it. */
export const toServiceView = (info: ServiceBroker.ServiceInfo, registry: string): ServiceView => {
  const metadata = recordOf(info.metadata) ?? {};
  // A registry describes its methods under `operations` (OpenAPI) or `tools` (MCP), each keyed by method name.
  const described = recordOf(metadata.operations) ?? recordOf(metadata.tools) ?? {};
  const pricing = recordOf(metadata.pricing);
  return {
    key: info.key,
    registry,
    // A provider names itself under `name` (a video generator's model name) where a registry listing says `title`.
    title: stringOf(metadata.title) ?? stringOf(metadata.name) ?? info.key,
    description: stringOf(metadata.description),
    version: info.version,
    url: stringOf(metadata.url),
    categories: stringsOf(metadata.categories),
    methods: info.methods.map((name) => {
      const method = recordOf(described[name]) ?? {};
      const summary = stringOf(method.summary) ?? stringOf(method.description);
      return {
        name,
        ...(summary !== undefined ? { summary } : {}),
        parameters: stringsOf(method.parameters),
        required: stringsOf(method.required),
      };
    }),
    auth: stringOf(metadata.auth),
    price: priceOf(metadata, pricing),
    pricing: pricing === undefined ? [] : pricingRows(pricing),
  };
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 3 });

const count = new Intl.NumberFormat('en-US');

/** Dollars to three significant digits, so a fraction of a cent per call still reads as a price. */
export const formatUsd = (value: number): string => usd.format(value);

/** A registry's size, with `+` where it is a lower bound. */
export const formatCount = (value: number, exact = true): string => `${count.format(value)}${exact ? '' : '+'}`;

/** `PAY_PER_EVENT` → `pay per event`. */
const humanize = (value: string): string =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();

const priceOf = (
  metadata: Readonly<Record<string, unknown>>,
  pricing: Readonly<Record<string, unknown>> | undefined,
): string | undefined => {
  if (pricing?.free === true) {
    return 'Free';
  }
  const perSecond = numberOf(metadata.pricePerSecond);
  if (perSecond !== undefined) {
    return `${formatUsd(perSecond)} per second`;
  }
  const price = numberOf(metadata.priceUsd);
  const model = stringOf(metadata.pricingModel) ?? stringOf(pricing?.model);
  if (price !== undefined) {
    return model ? `${formatUsd(price)} · ${humanize(model)}` : formatUsd(price);
  }
  return model ? humanize(model) : undefined;
};

/** Each pricing field as a row; a field in US dollars (`…Usd`, or under `events`) is formatted as a price. */
const pricingRows = (pricing: Readonly<Record<string, unknown>>): (readonly [string, string])[] =>
  Object.entries(pricing).flatMap(([field, value]): (readonly [string, string])[] => {
    if (typeof value === 'number') {
      if (!field.endsWith('Usd')) {
        return [[humanize(field), count.format(value)]];
      }
      const name = humanize(field.slice(0, -'Usd'.length));
      return [[name.includes('price') ? name : `${name} price`, formatUsd(value)]];
    }
    if (typeof value === 'string') {
      return [[humanize(field), field === 'model' ? humanize(value) : value]];
    }
    const nested = recordOf(value);
    // Booleans such as `free` are left to the one-line price, which already says so.
    return nested === undefined
      ? []
      : Object.entries(nested).flatMap(([name, price]): (readonly [string, string])[] =>
          typeof price === 'number' ? [[name, formatUsd(price)]] : [],
        );
  });

const recordOf = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : undefined;

const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const stringsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
