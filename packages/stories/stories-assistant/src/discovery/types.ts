//
// Copyright 2026 DXOS.org
//

/** A catalog the broker searches. */
export type RegistryInfo = {
  /** The registry's id: the prefix of every key it lists, e.g. `apis.guru`. */
  id: string;
  name: string;
  /** Where the catalog lives, e.g. `apis.guru`. */
  site: string;
  /** How many services it holds, as it states; absent for a registry that states none. */
  count?: number;
};

/** A service the agent reached, as its registry listed it. */
export type ServiceListing = {
  /** The broker key, prefixed by the registry's id, e.g. `apis.guru/gov.bc.ca:geocoder`. */
  key: string;
  /** The id of the registry that listed it. */
  registry: string;
  title: string;
  /** Every method the listing offers, as a script calls it. */
  methods: string[];
  /** What a call costs, in the registry's own terms, e.g. `$0.02 / s`; absent when it is free. */
  pricing?: string;
  /** Whether a call needs a credential the space must hold. */
  auth: 'none' | 'token';
};

export type ScriptStatus = 'running' | 'done' | 'failed';

export type CallStatus = 'pending' | 'ok' | 'failed';

export type ClipArtifact = {
  kind: 'clip';
  id: string;
  title: string;
  seconds: number;
  src: string;
  /** The service that made it. */
  serviceKey: string;
};

export type TableArtifact = {
  kind: 'table';
  id: string;
  title: string;
  columns: string[];
  rows: string[][];
  /** The service the rows came from. */
  serviceKey: string;
};

export type Artifact = ClipArtifact | TableArtifact;

/** One thing that happened in a session; `at` is when, in epoch milliseconds. */
export type DiscoveryEvent =
  | { type: 'session-started'; at: number; budgetUsd: number }
  | { type: 'registry-sized'; at: number; registry: RegistryInfo }
  | { type: 'script-started'; at: number; id: string; title: string; source: string }
  | { type: 'script-output'; at: number; id: string; line: string }
  | { type: 'script-finished'; at: number; id: string; status: Exclude<ScriptStatus, 'running'>; error?: string }
  | { type: 'service-discovered'; at: number; service: ServiceListing }
  | { type: 'call-started'; at: number; id: string; scriptId: string; key: string; method: string }
  | { type: 'call-finished'; at: number; id: string; costUsd: number; error?: string }
  | { type: 'artifact-produced'; at: number; artifact: Artifact };

export type ScriptView = {
  id: string;
  /** Position in the session, from 1. */
  index: number;
  title: string;
  source: string;
  status: ScriptStatus;
  output: string[];
  startedAt: number;
  finishedAt?: number;
  error?: string;
};

/** One call of a service's method, made by one script. */
export type CallView = {
  id: string;
  scriptId: string;
  key: string;
  method: string;
  status: CallStatus;
  /** What it cost; a failed call costs nothing. */
  costUsd: number;
  error?: string;
};

export type ServiceView = ServiceListing & {
  /** Calls made, by method. */
  calls: Record<string, number>;
  /** Failed calls, by method. */
  failures: Record<string, number>;
  costUsd: number;
  discoveredAt: number;
};

/** The view of a session, derived from its events by `reduce`. */
export type DiscoveryState = {
  budgetUsd: number;
  spentUsd: number;
  registries: RegistryInfo[];
  scripts: ScriptView[];
  calls: CallView[];
  services: ServiceView[];
  artifacts: Artifact[];
};
