//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import type * as Service from './Service.ts';

/** The file a build writes beside its modules, and the registry stores. */
export const FILENAME = 'manifest.json';

/** The module Worker Loader starts for a hosted service. */
export const MAIN_MODULE = 'index.mjs';

export const Meta = Schema.Struct({
  key: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  author: Schema.optional(Schema.String),
  source: Schema.optional(Schema.String),
  homePage: Schema.optional(Schema.String),
  icon: Schema.optional(Schema.Struct({ key: Schema.String, hue: Schema.optional(Schema.String) })),
  tags: Schema.optional(Schema.Array(Schema.String)),
  spec: Schema.optional(Schema.String),
});

/** A contract as a manifest names it. */
export const ContractRef = Schema.Struct({
  key: Schema.String,
  version: Schema.String,
  methods: Schema.Array(Schema.String),
});
export type ContractRef = Schema.Schema.Type<typeof ContractRef>;

/** A `dxos` or `worker` service, which EDGE runs under Worker Loader. */
export const HostedRuntime = Schema.Struct({
  kind: Schema.Literal('hosted'),
  source: Schema.Literals(['dxos', 'worker']),
  main: Schema.String,
  /** Contract key to entrypoint name. */
  entrypoints: Schema.Record(Schema.String, Schema.String),
});
export type HostedRuntime = Schema.Schema.Type<typeof HostedRuntime>;

export const ExternalRuntime = Schema.Struct({
  kind: Schema.Literal('external'),
  url: Schema.String,
});
export type ExternalRuntime = Schema.Schema.Type<typeof ExternalRuntime>;

export const Manifest = Schema.Struct({
  service: Meta,
  version: Schema.String,
  contracts: Schema.Array(ContractRef),
  runtime: Schema.Union([HostedRuntime, ExternalRuntime]),
});
export type Manifest = Schema.Schema.Type<typeof Manifest>;

export const decode = Schema.decodeUnknownSync(Manifest);

/** The manifest of a config at `version`; a hosted one names the entrypoint of each contract. */
export const fromConfig = (
  config: Service.ServiceConfig,
  version: string,
  entrypoints?: Record<string, string>,
): Manifest => ({
  service: config.service,
  version,
  contracts: config.contracts.map((contract) => ({
    key: contract.key,
    version: contract.version,
    methods: Object.keys(contract.shape.methods),
  })),
  runtime:
    config.runtime.kind === 'external'
      ? { kind: 'external', url: config.runtime.url }
      : {
          kind: 'hosted',
          source: config.runtime.kind,
          main: MAIN_MODULE,
          entrypoints: config.runtime.kind === 'worker' ? { ...config.runtime.entrypoints } : (entrypoints ?? {}),
        },
});
