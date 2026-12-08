//
// Copyright 2026 DXOS.org
//

/** A catalog the broker searches, with how many services it holds. */
export type RegistryInfo = {
  /** The registry's id: the prefix of every key it lists, e.g. `apis.guru`. */
  id: string;
  name: string;
  /** Where the catalog lives, e.g. `apis.guru`. */
  site: string;
  count: number;
  /** False when `count` is a lower bound. */
  exact: boolean;
};

/** A service the agent found in a registry, as the registry listed it. */
export type ServiceListing = {
  /** The broker key, prefixed by the registry's id, e.g. `apis.guru/gov.bc.ca:geocoder`. */
  key: string;
  /** The id of the registry that listed it. */
  registry: string;
  title: string;
  description?: string;
  /** Every method the listing offers. */
  methods: string[];
  /** What a call costs, in the registry's own terms, e.g. `$0.001 / place`. */
  pricing?: string;
  /** Whether a call needs a credential the space must hold. */
  auth: 'none' | 'token';
};

export type MessageRole = 'user' | 'assistant';

export type ScriptStatus = 'running' | 'done' | 'failed';

export type ClipArtifact = {
  kind: 'clip';
  id: string;
  title: string;
  seconds: number;
  width: number;
  height: number;
  /** An image URL shown before the clip plays. */
  poster: string;
  /** The clip itself; absent in a recording, which keeps only the poster. */
  src?: string;
  /** The service that made it. */
  serviceKey: string;
};

export type ItineraryArtifact = {
  kind: 'itinerary';
  id: string;
  title: string;
  days: { label: string; weather: string; items: string[] }[];
  notes: string[];
};

export type TableArtifact = {
  kind: 'table';
  id: string;
  title: string;
  columns: string[];
  rows: string[][];
  /** The service the rows came from. */
  serviceKey?: string;
};

export type Artifact = ClipArtifact | ItineraryArtifact | TableArtifact;

/**
 * One thing that happened in an agent session. `at` is milliseconds since the session started, so a recording can be
 * replayed with its own pacing and a live source can stamp events as they occur.
 */
export type DemoEvent =
  | { type: 'session-started'; at: number; budgetUsd: number }
  | { type: 'registry-sized'; at: number; registry: RegistryInfo }
  | { type: 'message'; at: number; id: string; role: MessageRole; text: string }
  | { type: 'script-started'; at: number; id: string; title: string; source: string }
  | { type: 'script-output'; at: number; id: string; line: string }
  | { type: 'script-finished'; at: number; id: string; status: Exclude<ScriptStatus, 'running'>; error?: string }
  | { type: 'service-discovered'; at: number; service: ServiceListing }
  | {
      type: 'service-call';
      at: number;
      key: string;
      method: string;
      scriptId: string;
      costUsd: number;
      /** Why the call failed; a failed call is counted but costs nothing. */
      error?: string;
    }
  | { type: 'artifact-produced'; at: number; artifact: Artifact };

export type DemoEventType = DemoEvent['type'];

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

export type ServiceView = ServiceListing & {
  /** Calls made, by method. */
  calls: Record<string, number>;
  /** Failed calls, by method. */
  failures: Record<string, number>;
  costUsd: number;
  discoveredAt: number;
};

/** What the assistant panel shows, in order: messages, and the scripts run between them. */
export type TranscriptEntry =
  | { kind: 'message'; id: string; role: MessageRole; text: string; at: number }
  | { kind: 'script'; id: string };

/** The view of a session, derived from its events by {@link reduce}. */
export type DiscoveryState = {
  budgetUsd: number;
  spentUsd: number;
  /** The `at` of the latest event. */
  now: number;
  registries: RegistryInfo[];
  transcript: TranscriptEntry[];
  scripts: ScriptView[];
  services: ServiceView[];
  artifacts: Artifact[];
};
