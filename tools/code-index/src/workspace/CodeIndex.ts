//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as DecisionModel from 'effect/ai/DecisionModel';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { join } from 'node:path';

import * as Declarations from '../Declarations.ts';
import * as Cache from '../design/Cache.ts';
import * as Design from '../design/Design.ts';
import * as McpServer from '../mcp/Server.ts';
import * as Ontology from '../Ontology.ts';
import * as Store from '../Store.ts';
import * as Summary from '../Summary.ts';
import * as Diagram from './Diagram.ts';
import * as Events from './Events.ts';
import * as Log from './Log.ts';

/**
 * The code index as Effect services, which the assistant's code reaches with `yield*`
 * (`const rdf = yield* CodeIndex.Rdf`). `Rdf`, `Symbols` and `Design` read the index; `Display`
 * and `Storage` belong to one project, so each turn is handed its own.
 */

export class Failure extends Data.TaggedError('code-index/Failure')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

const failure = (cause: { readonly message: string }) => new Failure({ message: cause.message, cause });

/** One SPARQL SELECT row: variable name to its term's lexical value. */
export type Row = Record<string, string>;

/** Rows a query returns at most; a query the model forgot to `LIMIT` would otherwise flood its context. */
export const MAX_ROWS = 500;

/** Edges of a diagram checked against the index; enough to catch a pattern of invented ones. */
const MAX_CHECKED_EDGES = 80;

export interface RdfApi {
  readonly query: (sparql: string) => Effect.Effect<Row[], Failure>;
  readonly ask: (sparql: string) => Effect.Effect<boolean, Failure>;
  readonly prefixes: Effect.Effect<Record<string, string>>;
  readonly vocabulary: Effect.Effect<readonly Summary.VocabularyCount[], Failure>;
}

export class Rdf extends Context.Service<Rdf, RdfApi>()('code-index/Rdf') {}

export type UsagesOptions = {
  readonly kind?: 'api' | 'impl' | 'all';
  readonly includeTests?: boolean;
  readonly limit?: number;
};

export interface SymbolsApi {
  readonly declarations: (name: string) => Effect.Effect<Declarations.Declaration[], Failure>;
  readonly usages: (symbol: string, options?: UsagesOptions) => Effect.Effect<unknown, Failure>;
}

export class Symbols extends Context.Service<Symbols, SymbolsApi>()('code-index/Symbols') {}

export type SubgraphOptions = { readonly budget?: number; readonly threshold?: number };

export interface DesignApi {
  readonly subgraph: (
    prompt: string,
    options?: SubgraphOptions,
  ) => Effect.Effect<Design.GraphData & { grouping: string; scorer: string }, Failure>;
}

/** `Design` to the model's code (`CodeIndex.Design`); named apart here from the module it is built on. */
export class DesignService extends Context.Service<DesignService, DesignApi>()('code-index/Design') {}

export interface DisplayApi {
  readonly markdown: (content: string, title?: string) => Effect.Effect<void, Failure>;
  /** Resolves to the edges between two IRI boxes that no triple links directly. */
  readonly diagram: (diagram: unknown, title?: string) => Effect.Effect<{ unbacked: string[] }, Failure>;
  readonly table: (rows: readonly Record<string, unknown>[], title?: string) => Effect.Effect<void, Failure>;
  readonly json: (value: unknown, title?: string) => Effect.Effect<void, Failure>;
  readonly text: (content: string, title?: string) => Effect.Effect<void, Failure>;
  readonly graph: (graph: unknown, title?: string) => Effect.Effect<void, Failure>;
  readonly clear: Effect.Effect<void, Failure>;
}

export class Display extends Context.Service<Display, DisplayApi>()('code-index/Display') {}

export interface StorageApi {
  readonly get: (key: string) => Effect.Effect<unknown, Failure>;
  readonly set: (key: string, value: unknown) => Effect.Effect<void, Failure>;
  readonly keys: Effect.Effect<string[], Failure>;
}

export class Storage extends Context.Service<Storage, StorageApi>()('code-index/Storage') {}

/** Every service the assistant's code is handed. */
export type Services = Rdf | Symbols | DesignService | Display | Storage;

const isIndexIri = (ref: string): boolean => ref.startsWith(Ontology.IRI_BASE) && !/[\s<>"{}|^`\\]/.test(ref);

const stringify = (value: unknown): string => {
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
};

/** The index's read services: `Rdf`, `Symbols` and `Design`, over one store. */
export const indexLayer: Layer.Layer<Rdf | Symbols | DesignService, never, Store.Store> = Layer.effectContext(
  Effect.gen(function* () {
    const store = yield* Store.Store;
    const vocabulary = yield* Effect.cached(Effect.map(Summary.load(store), (summary) => summary.vocabulary));
    // Optional: without a decision model the design graph is scored by the baseline, without an explorer it does not
    // expand the question.
    const decisions = yield* Effect.serviceOption(DecisionModel.DecisionModel);
    const explorer = yield* Effect.serviceOption(LanguageModel.LanguageModel);
    const designCache = yield* Effect.cached(Cache.open(join(store.dir, 'design-cache.jsonl')));
    const mcp = yield* Effect.cached(McpServer.handlers(store));

    const rdf: RdfApi = {
      query: (sparql) =>
        store.select(sparql).pipe(
          Effect.map((rows) => rows.slice(0, MAX_ROWS)),
          Effect.mapError(failure),
        ),
      ask: (sparql) => store.ask(sparql).pipe(Effect.mapError(failure)),
      prefixes: Effect.succeed(Ontology.prefixes),
      vocabulary: vocabulary.pipe(Effect.mapError(failure)),
    };

    const symbols: SymbolsApi = {
      declarations: (name) => Declarations.find(store, name).pipe(Effect.mapError(failure)),
      usages: (symbol, options = {}) =>
        mcp.pipe(
          Effect.flatMap((handlers) => handlers.usages({ symbol, ...options })),
          Effect.mapError(failure),
        ),
    };

    const design: DesignApi = {
      subgraph: (prompt, options = {}) =>
        designCache.pipe(
          Effect.flatMap((cache) => Design.subgraph(store, cache, decisions, { prompt, ...options }, explorer)),
          Effect.mapError(failure),
        ),
    };

    return Context.make(Rdf, rdf).pipe(Context.add(Symbols, symbols), Context.add(DesignService, design));
  }),
);

export type ProjectOptions = {
  readonly projectId: string;
  /** Called with each panel as it is published, so the canvas shows it while the code is still running. */
  readonly present: (presented: Events.Presented) => Effect.Effect<void>;
  /** Called when the code empties the canvas. */
  readonly clear: Effect.Effect<void>;
};

/** One project's `Display` and `Storage`. */
export const projectLayer = ({
  projectId,
  present,
  clear,
}: ProjectOptions): Layer.Layer<Display | Storage, never, Store.Store | Log.Log> =>
  Layer.effectContext(
    Effect.gen(function* () {
      const store = yield* Store.Store;
      const log = yield* Log.Log;

      // A box naming an index IRI that has no facts is an IRI the model made up, and a click on it would open nothing.
      const missingRefs = (source: string): Effect.Effect<void, Failure> =>
        Effect.forEach(
          [...new Set(Diagram.refs(source))].filter(isIndexIri),
          (iri) =>
            store
              .ask(`ASK { { <${iri}> ?p ?o } UNION { ?s ?p <${iri}> } }`)
              .pipe(Effect.map((found) => (found ? [] : [iri]))),
          { concurrency: 4 },
        ).pipe(
          Effect.mapError(failure),
          Effect.flatMap((missing) => {
            const unknown = missing.flat();
            return unknown.length === 0
              ? Effect.void
              : Effect.fail(
                  new Failure({
                    message: `These refs name nothing in the index; use IRIs a query returned:\n${unknown.map((iri) => `  ${iri}`).join('\n')}`,
                  }),
                );
          }),
        );

      const unbackedEdges = (source: string): Effect.Effect<string[], Failure> =>
        Effect.forEach(
          Diagram.refEdges(source)
            .filter(({ from, to }) => isIndexIri(from) && isIndexIri(to))
            .slice(0, MAX_CHECKED_EDGES),
          ({ from, to, text }) =>
            store
              .ask(`ASK { { <${from}> ?p <${to}> } UNION { <${to}> ?p <${from}> } }`)
              .pipe(Effect.map((linked) => (linked ? [] : [text]))),
          { concurrency: 4 },
        ).pipe(
          Effect.map((results) => results.flat()),
          Effect.mapError(failure),
        );

      const publish = (kind: Events.PresentationKind, content: string, title?: string) =>
        present(new Events.Presented({ kind, title, content }));

      const display: DisplayApi = {
        markdown: (content, title) => publish('markdown', content, title),
        diagram: (diagram, title) =>
          Diagram.stored(typeof diagram === 'string' ? diagram : stringify(diagram)).pipe(
            Effect.mapError(failure),
            Effect.tap(missingRefs),
            Effect.tap((content) => publish('diagram', content, title)),
            Effect.flatMap(unbackedEdges),
            Effect.map((unbacked) => ({ unbacked })),
          ),
        table: (rows, title) => publish('table', stringify(rows), title),
        json: (value, title) => publish('json', stringify(value), title),
        text: (content, title) => publish('text', content, title),
        graph: (graph, title) => publish('graph', stringify(graph), title),
        clear,
      };

      const storage: StorageApi = {
        get: (key) =>
          log.getValue(projectId, key).pipe(
            Effect.map((value) => (value === undefined ? undefined : JSON.parse(value))),
            Effect.mapError(failure),
          ),
        set: (key, value) => log.setValue(projectId, key, JSON.stringify(value ?? null)).pipe(Effect.mapError(failure)),
        keys: log.listKeys(projectId).pipe(Effect.mapError(failure)),
      };

      return Context.make(Display, display).pipe(Context.add(Storage, storage));
    }),
  );
