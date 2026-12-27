//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Budget from '@dxos/compute/Budget';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

/** The mock registry's id; every listing's key starts with it. */
export const REGISTRY = 'mock';

/** How a listing is priced, in the `pricing` metadata a registry states. */
export type Pricing = { readonly perCall: number } | { readonly perSecond: number };

type Entry = {
  readonly name: string;
  readonly title: string;
  readonly method: string;
  readonly pricing: Pricing;
};

const ENTRIES: readonly Entry[] = [
  { name: 'video', title: 'Video generation', method: 'generate', pricing: { perSecond: 0.12 } },
  { name: 'web-scraper', title: 'Web scraper', method: 'run', pricing: { perCall: 0.25 } },
  { name: 'search', title: 'Web search', method: 'search', pricing: { perCall: 0.005 } },
  { name: 'weather', title: 'Weather forecast', method: 'forecast', pricing: { perCall: 0.0015 } },
  { name: 'database', title: 'Workspace database', method: 'query', pricing: { perCall: 0 } },
];

/** Priced listings as a registry returns them, so a mock cost is read the way a real one would be. */
export const listings: readonly ServiceBroker.ServiceInfo[] = ENTRIES.map(({ name, title, method, pricing }) =>
  ServiceRegistry.listing({
    registry: REGISTRY,
    name,
    methods: [method],
    metadata: { title, description: title, source: REGISTRY, pricing },
  }),
);

/** The listing for a mock service by its registry-local name. */
export const listing = (name: string): ServiceBroker.ServiceInfo => {
  const info = listings.find((candidate) => candidate.key === ServiceRegistry.keyOf(REGISTRY, name));
  if (!info) {
    throw new Error(`No mock service: ${name}`);
  }
  return info;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What one call costs at the listing's stated price; `seconds` scales a per-second price. */
export const price = (info: ServiceBroker.ServiceInfo, seconds = 1): number => {
  const pricing = isRecord(info.metadata) ? info.metadata.pricing : undefined;
  if (!isRecord(pricing)) {
    return 0;
  }
  const { perCall, perSecond } = pricing;
  return typeof perCall === 'number' ? perCall : typeof perSecond === 'number' ? perSecond * seconds : 0;
};

export type CallOptions = Budget.Attribution & {
  readonly toolCallId?: string;
  readonly seconds?: number;
  readonly timestamp?: number;
};

/** The cost record a broker would write for one call to a mock service. */
export const call = (
  name: string,
  { seconds, timestamp = Date.now(), ...options }: CallOptions = {},
): Budget.CostRecord => {
  const info = listing(name);
  return {
    service: info.key,
    method: info.methods[0] ?? 'call',
    costUsd: price(info, seconds),
    timestamp,
    ...options,
  };
};
