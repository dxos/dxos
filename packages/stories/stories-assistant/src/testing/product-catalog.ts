//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { DXN } from '@dxos/keys';
import { trim } from '@dxos/util';

//
// A product catalog the support agents consult before they answer: a service the host provides, reached by an
// operation the agent calls as a tool.
//

export const Product = Schema.Struct({
  name: Schema.String,
  summary: Schema.String,
  plans: Schema.Array(Schema.String),
  facts: Schema.Array(Schema.String),
  docs: Schema.String,
});

export interface Product extends Schema.Schema.Type<typeof Product> {}

/** The products the catalog knows, keyed by the name a customer uses. */
export const PRODUCTS: readonly Product[] = [
  {
    name: 'Workers',
    summary: 'Runs JavaScript, TypeScript and WebAssembly on Cloudflare’s network, close to the user.',
    plans: ['Free', 'Paid'],
    facts: ['Deployed with `wrangler deploy`.', 'Bindings give a Worker access to storage, queues and databases.'],
    docs: 'https://developers.cloudflare.com/workers/',
  },
  {
    name: 'Hyperdrive',
    summary: 'Pools and caches connections from Workers to an existing database.',
    plans: ['Free', 'Paid'],
    facts: [
      'Supports PostgreSQL and MySQL databases, including Amazon Aurora and RDS.',
      'A Worker binds a Hyperdrive configuration made from the database’s connection string.',
    ],
    docs: 'https://developers.cloudflare.com/hyperdrive/',
  },
  {
    name: 'Cron Triggers',
    summary: 'Runs a Worker’s scheduled handler on a cron schedule.',
    plans: ['Free', 'Paid'],
    facts: [
      'Tested locally with `wrangler dev --test-scheduled`, then a request to `/__scheduled`.',
      'Schedules are set in the `triggers.crons` field of the Wrangler configuration.',
    ],
    docs: 'https://developers.cloudflare.com/workers/configuration/cron-triggers/',
  },
  {
    name: 'R2',
    summary: 'Object storage with no egress fees, reachable from a Worker binding or the S3 API.',
    plans: ['Free', 'Paid'],
    facts: ['Buckets are bound to a Worker in the Wrangler configuration.'],
    docs: 'https://developers.cloudflare.com/r2/',
  },
  {
    name: 'D1',
    summary: 'A serverless SQL database built on SQLite.',
    plans: ['Free', 'Paid'],
    facts: ['Migrations are applied with `wrangler d1 migrations apply`.'],
    docs: 'https://developers.cloudflare.com/d1/',
  },
];

/** The catalog contract: a host provides it, and the lookup operation reaches it through the service broker. */
export const ProductCatalog = Service.make('com.example.service.productCatalog', {
  version: '0.1.0',
  methods: {
    lookup: {
      payload: Schema.Struct({ name: Schema.String }),
      success: Schema.Struct({ product: Schema.optional(Product) }),
    },
    list: {
      payload: Schema.Struct({}),
      success: Schema.Array(Schema.String),
    },
  },
  properties: {},
  events: {},
});

/** One call of the catalog, as the services column shows it. */
export type CatalogCall = { readonly method: 'lookup' | 'list'; readonly query?: string; readonly found: boolean };

/**
 * The calls the catalog has answered, for the story to show; the host's broker describes the provider but counts no
 * calls to a provider in its own host.
 */
export class CatalogLog {
  #calls: readonly CatalogCall[] = [];
  readonly #listeners = new Set<() => void>();

  get calls(): readonly CatalogCall[] {
    return this.#calls;
  }

  record(call: CatalogCall): void {
    this.#calls = [...this.#calls, call];
    this.#listeners.forEach((listener) => listener());
  }

  /** Forgets every call, for a story that mounts again. */
  reset(): void {
    this.#calls = [];
    this.#listeners.forEach((listener) => listener());
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

/** Shared by the provider and the services column, which run in the same story. */
export const catalogLog = new CatalogLog();

const normalize = (value: string) => value.trim().toLowerCase();

/** Provides the catalog for the application lifecycle, from {@link PRODUCTS}. */
export const ProductCatalogProvider = Service.provide(ProductCatalog, {
  id: 'example/product-catalog',
  lifecycle: 'application',
  make: () =>
    Layer.succeed(ProductCatalog, {
      lookup: ({ name }) =>
        Effect.sync(() => {
          const product = PRODUCTS.find((candidate) => normalize(candidate.name) === normalize(name));
          catalogLog.record({ method: 'lookup', query: name, found: product !== undefined });
          return { product };
        }),
      list: () =>
        Effect.sync(() => {
          catalogLog.record({ method: 'list', found: true });
          return PRODUCTS.map((product) => product.name);
        }),
    }),
});

/** Looks a product up in the catalog, so an answer states what the product does and on which plans. */
export const LookupProduct = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.productCatalog.lookup'),
    name: 'Look up product',
    description: trim`
      Looks a product up in the product catalog by its name (for example "Hyperdrive" or "Cron Triggers") and returns
      what it does, the plans it is on, facts about it and its documentation.
    `,
    icon: 'ph--package--regular',
  },
  input: Schema.Struct({
    product: Schema.String.annotate({ description: 'The name of the product.' }),
  }),
  output: Schema.String,
  services: [ProductCatalog],
});

export const ProductCatalogHandlers = OperationHandlerSet.make(
  LookupProduct.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ product: name }) {
        const catalog = yield* ProductCatalog;
        const { product } = yield* catalog.lookup({ name }).pipe(Effect.orDie);
        if (!product) {
          const known = yield* catalog.list({}).pipe(Effect.orDie);
          return `The catalog has no product named "${name}". It lists: ${known.join(', ')}.`;
        }
        return [
          `${product.name}: ${product.summary}`,
          `Plans: ${product.plans.join(', ')}.`,
          ...product.facts.map((fact) => `- ${fact}`),
          `Docs: ${product.docs}`,
        ].join('\n');
      }),
    ),
  ),
);

export const PRODUCT_CATALOG_SKILL_KEY = 'com.example.skill.productCatalog';

const makeProductCatalogSkill = () =>
  Skill.make({
    key: PRODUCT_CATALOG_SKILL_KEY,
    name: 'Product catalog',
    description: 'Looks up the products customers ask about.',
    tools: Skill.toolDefinitions({ operations: [LookupProduct] }),
    instructions: Template.make({
      source: trim`
        {{! Product catalog }}

        Before you answer a customer's question, or write a document about a product, look the product up with
        look-up-product, and state only what the catalog says about it.
      `,
    }),
  });

export const ProductCatalogSkill: Skill.Definition = { key: PRODUCT_CATALOG_SKILL_KEY, make: makeProductCatalogSkill };

/** Contributes the product catalog service, the operation that reaches it, and the skill that offers it as a tool. */
export const ProductCatalogPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.productCatalog'), name: 'Product catalog' }),
).pipe(
  Plugin.addModule({
    id: 'com.example.plugin.productCatalog.module.service',
    activatesOn: ActivationEvents.Startup,
    provides: [Capabilities.ServiceProvider, AppCapabilities.SkillDefinition, Capabilities.OperationHandler],
    activate: () =>
      Effect.sync(() => {
        catalogLog.reset();
        return [
          Capability.contribute(Capabilities.ServiceProvider, ProductCatalogProvider),
          Capability.contribute(AppCapabilities.SkillDefinition, ProductCatalogSkill),
          Capability.contribute(Capabilities.OperationHandler, ProductCatalogHandlers),
        ];
      }),
  }),
  Plugin.make,
);
