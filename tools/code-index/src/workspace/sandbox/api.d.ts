//
// Copyright 2026 DXOS.org
//
// The code index's services, as the assistant's `eval` code sees them (`CodeIndex.ts` implements
// them). Handed to the model verbatim (see `Docs.ts`), so every change here is a change to what the
// agent is told.
//

/** An Effect: run it with `yield*` inside your program. */
declare type Effect<A, E = never> = { readonly [Symbol.iterator]: () => Iterator<unknown, A> } & { readonly _E?: E };

/** A service: `const rdf = yield* CodeIndex.Rdf` hands you its methods. */
declare type Service<T> = Effect<T>;

/** One SPARQL SELECT row: variable name to its term's lexical value. */
declare type Row = Record<string, string>;

declare type Kind = 'markdown' | 'diagram' | 'table' | 'json' | 'text' | 'graph';

/** One node of a `display.graph` presentation. */
declare type GraphNode = {
  id: string;
  label: string;
  /** Nodes sharing a group cluster together and collapse into one on click. */
  group?: string;
  /** Relevance in [0, 1]: drives size and opacity (default 1). */
  score?: number;
  /** `false` hides the node until the user asks for everything (default true). */
  kept?: boolean;
  /** Shown when the user clicks the node — e.g. path, kind, doc, snippet. */
  card?: Record<string, unknown>;
};

declare type GraphEdge = { from: string; to: string; kind?: string };

/** One box of a `display.diagram` graph. */
declare type DiagramNode = {
  /** Any string — a package name, a path; edges and `group` refer to boxes by it. */
  id: string;
  /** What the box says (default: the id). At most ~17 characters reads on one line. */
  label?: string;
  /** The id of the group the box sits in. */
  group?: string;
  /**
   * What the box depicts, which the user sees when they click it: an IRI from a query row (the
   * index then shows that resource's facts), or a repository-relative path.
   */
  ref?: string;
};

/**
 * `from` relates to `to`. `relation` names what the edge means and the arrow follows from it; the
 * `from` end is the child, the whole, the owner or the "one" side: `extends`, `implements`,
 * `composes`, `owns`, `one-to-many`, `many-to-many`, `depends-on`. Absent is a plain arrow.
 */
declare type DiagramEdge = {
  from: string;
  to: string;
  /** Label only the edges that say something; unlabelled edges route more cleanly. */
  label?: string;
  relation?: 'extends' | 'implements' | 'composes' | 'owns' | 'one-to-many' | 'many-to-many' | 'depends-on';
};

/** A framed, tinted cluster of boxes. Groups do not nest. */
declare type DiagramGroup = { id: string; label?: string };

/** A diagram as data, for one built from query rows; it is written out as the diagram DSL. */
declare type DiagramGraph = {
  /** The way arrows read (default `down`). */
  flow?: 'down' | 'up' | 'right' | 'left';
  /**
   * Drop every unlabelled, untyped edge a longer path already implies. Pass it for dependency and
   * import graphs, where most edges are transitive and drawing them all makes a wall of lines.
   */
  reduce?: boolean;
  nodes: DiagramNode[];
  edges?: DiagramEdge[];
  groups?: DiagramGroup[];
};

declare type GraphData = { nodes: GraphNode[]; edges: GraphEdge[] };

/** One declaration of a name, as `symbols.declarations` returns it. */
declare type Declaration = {
  iri: string;
  name: string;
  kind?: string;
  /** Repository-relative path of the declaring file. */
  path: string;
  /** The declaring file's package, e.g. `@dxos/edge-client`. */
  package?: string;
  exported: boolean;
  /** Reachable from the package's public entry points. */
  packagePublic: boolean;
  /** `test` for a *.test.* / *.spec.* file, `story` for *.stories.*. */
  role: 'impl' | 'test' | 'story';
};

/** What a service call fails with; `message` says what was wrong. */
declare type Failure = { readonly _tag: 'code-index/Failure'; readonly message: string };

declare namespace CodeIndex {
  /**
   * The code index: this repository's files, packages, symbols and the relations between them, as an
   * RDF graph. Every file lives in its own named graph and the default graph is their union, so a
   * pattern without a `GRAPH` clause matches everything.
   */
  const Rdf: Service<{
    /** Runs a SPARQL SELECT. Prefer `LIMIT` — the graph has millions of quads. */
    query(sparql: string): Effect<Row[], Failure>;
    /** Runs a SPARQL ASK. */
    ask(sparql: string): Effect<boolean, Failure>;
    /** The prefix map the index writes, e.g. `deus:` → `https://dxos.org/vocab/deus#`. */
    prefixes: Effect<Record<string, string>>;
    /**
     * Every class and predicate present in the graph, with how many quads use it — the derived ones
     * (`EffectLayer`, `providesService`, …) included. Read this before guessing a predicate name.
     */
    vocabulary: Effect<{ term: string; kind: 'class' | 'property'; count: number }[], Failure>;
  }>;

  /**
   * Symbol lookups that rank the way a person would. Use these rather than hand-written SPARQL to find
   * where something is defined or who uses it: a bare name often has several declarations — the real
   * one plus test doubles and story locals — and an unordered query returns whichever comes first.
   */
  const Symbols: Service<{
    /**
     * Every declaration of `name` (a bare name, or a canonical one like `Order.natural`), best first:
     * package-public, then exported, then impl over story over test. `[0]` is the definition.
     */
    declarations(name: string): Effect<Declaration[], Failure>;
    /**
     * Who uses a declaration, through barrels, re-exports and namespaces, grouped by package — the MCP
     * `usages` tool. `symbol` is a name, an IRI or `<path>#<name>`; a name with several equally good
     * declarations returns them as `candidates` and no `declaration`.
     */
    usages(
      symbol: string,
      options?: { kind?: 'api' | 'impl' | 'all'; includeTests?: boolean; limit?: number },
    ): Effect<
      {
        declaration?: string;
        candidates: { iri: string; types: string[]; matchedBy: string }[];
        packages: {
          package: string;
          counts: { impl: number; test: number; story: number };
          files: { path: string; role: 'impl' | 'test' | 'story'; symbols: string[]; via: 'direct' | 'barrel' }[];
        }[];
        reexportedBy: string[];
        total: { symbols: number; files: number; packages: number; impl: number; test: number; story: number };
        truncated: boolean;
        hint?: string;
      },
      Failure
    >;
  }>;

  /**
   * Design questions ("how does X wire its services?"). `subgraph` has a small model query the index
   * for the prompt, selects from what the queries found (tests and internals hidden unless the prompt
   * asks, relevance by System One when the host has a key, boosted by connectivity, kept connected) and
   * returns the scored graph — ready for `Display.graph`, with the relevant nodes `kept`.
   * Takes seconds to a minute; call it once per question.
   */
  const Design: Service<{
    subgraph(
      prompt: string,
      options?: { budget?: number; threshold?: number },
    ): Effect<GraphData & { grouping: string; scorer: string }, Failure>;
  }>;

  /**
   * The only channel to the user's screen. Anything not published here is invisible to them — a
   * result described in prose but never displayed has not been shown. Each call appends a panel to
   * the canvas, which opens as a split screen beside the chat.
   */
  const Display: Service<{
    /** Markdown (GFM), rendered without raw HTML; a diagram goes in its own `diagram` call. */
    markdown(content: string, title?: string): Effect<void, Failure>;
    /**
     * A boxes-and-arrows diagram, laid out and drawn by the illustrator's semantic engine. Pass the
     * diagram DSL (see `DIAGRAM DSL` in your instructions) — statements naming boxes, edges and
     * groups, plus only the placement you care about — or a `DiagramGraph` built from query rows,
     * which is written out as the same DSL. Put an IRI from the query in each box's `ref` so the
     * user can click through to it. Fails (with the line and column) on source that does not read,
     * has no boxes, or names an index IRI with no facts. Succeeds with the edges between two IRI
     * boxes that no triple links directly — check those; an edge may still be right if it
     * summarises a longer path.
     */
    diagram(diagram: string | DiagramGraph, title?: string): Effect<{ unbacked: string[] }, Failure>;
    /** An array of uniform objects, rendered as a table. */
    table(rows: readonly Record<string, unknown>[], title?: string): Effect<void, Failure>;
    /** Any value, rendered as pretty JSON. */
    json(value: unknown, title?: string): Effect<void, Failure>;
    /** Preformatted text. */
    text(content: string, title?: string): Effect<void, Failure>;
    /**
     * An interactive force-directed graph: for exploring a structure too big for one diagram. Prefer
     * `diagram` for a final answer of a dozen boxes.
     */
    graph(graph: GraphData, title?: string): Effect<void, Failure>;
    /** Empties the canvas. */
    clear: Effect<void, Failure>;
  }>;

  /** Persistent, per-project key/value memory. Values are JSON-encoded; survives restarts. */
  const Storage: Service<{
    get(key: string): Effect<unknown, Failure>;
    set(key: string, value: unknown): Effect<void, Failure>;
    keys: Effect<string[], Failure>;
  }>;
}
