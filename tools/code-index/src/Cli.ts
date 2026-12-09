//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Argument from 'effect/cli/Argument';
import * as Command from 'effect/cli/Command';
import * as Flag from 'effect/cli/Flag';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { readFile } from 'node:fs/promises';
import { extname, relative, resolve } from 'node:path';

import * as Crawler from './Crawler.ts';
import * as DesignCli from './design/DesignCli.ts';
import * as Indexer from './Indexer.ts';
import * as Lock from './mcp/Lock.ts';
import * as Ontology from './Ontology.ts';
import * as Reasoner from './Reasoner.ts';
import * as Store from './Store.ts';
import * as Chat from './workspace/Chat.ts';
import * as IssueCli from './workspace/IssueCli.ts';
import * as Log from './workspace/Log.ts';
import * as Models from './workspace/Models.ts';
import * as ThreadsCli from './workspace/ThreadsCli.ts';
import * as Workspace from './workspace/Workspace.ts';

/**
 * The `code-index` command surface. Every command runs against one store, which defaults to
 * `<git root>/node_modules/.code-index` for the repository containing the working directory.
 */

/** The bundled rule files; read `rules/50-example.n3` before adding rules of your own. */
export const DEFAULT_RULES = Reasoner.BUNDLED_DIR;

const rootFlag = Flag.String('root').pipe(
  Flag.withDescription('Repository root to index (default: the git root of the working directory).'),
  Flag.optional,
);

const storeFlag = Flag.String('store').pipe(
  Flag.withDescription('Store directory (default: <root>/node_modules/.code-index).'),
  Flag.optional,
);

const jsonFlag = Flag.Boolean('json').pipe(Flag.withDefault(false), Flag.withDescription('Emit JSON.'));

/** Both defaults come from git, so the same store is found from anywhere inside the repository. */
const resolveRoot = (root: Option.Option<string>): Effect.Effect<string, Crawler.CrawlError> =>
  Option.match(root, { onNone: () => Crawler.gitRoot(), onSome: (value) => Effect.succeed(resolve(value)) });

const storePath = (root: string, dir: Option.Option<string>): string =>
  Option.match(dir, { onNone: () => Crawler.storeDir(root), onSome: resolve });

const storeLayer = (root: string, dir: Option.Option<string>) => {
  const path = storePath(root, dir);
  return Lock.layer(path, () => Store.layer(path));
};

const emit = (json: boolean, value: unknown, text: () => string): Effect.Effect<void> =>
  Console.log(json ? JSON.stringify(value, null, 2) : text());

const seconds = (ms: number): string => (ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`);

const PHASE_WIDTH = 10;

const REASONER_WIDTH = 16;

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

const phaseLine = (phase: string, detail: string): string => `${phase.padEnd(PHASE_WIDTH)}${detail}`;

/** One aligned line per completed phase of an indexing pass. */
const formatProgress = (progress: Indexer.Progress): string => {
  switch (progress.phase) {
    case 'scan':
      return phaseLine(
        'scan',
        `${seconds(progress.ms)} (${plural(progress.scanned, 'file')}, ${progress.changed} changed)`,
      );
    case 'parse':
      // Summed across concurrent batches, so on a wide pool it exceeds the wall-clock total.
      return phaseLine(
        'parse',
        progress.files > 0
          ? `${seconds(progress.ms)} (${plural(progress.files, 'file')}, all workers)`
          : 'no changed files',
      );
    case 'commit':
      return phaseLine('commit', seconds(progress.ms));
    case 'reasoner':
      return `  ${progress.outcome.name.padEnd(REASONER_WIDTH)} ${String(progress.outcome.derived).padStart(8)}  ${seconds(progress.outcome.durationMs)}`;
    case 'reason':
      return phaseLine('reason', seconds(progress.ms));
    case 'reason-skipped':
      return phaseLine('reason', 'skipped');
    case 'summary':
      return phaseLine('summary', seconds(progress.ms));
  }
};

const index = Command.make(
  'index',
  {
    root: rootFlag,
    store: storeFlag,
    json: jsonFlag,
    force: Flag.Boolean('force').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Reindex every file, ignoring recorded mtimes.'),
    ),
    workers: Flag.Int('workers').pipe(Flag.withDescription('Parsing workers.'), Flag.optional),
    rules: Flag.String('rules').pipe(
      Flag.withDescription('N3 rules file or directory, recomputed at the end of the pass (default: bundled rules/).'),
      Flag.optional,
    ),
    noReason: Flag.Boolean('no-reason').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Skip the reasoning phase.'),
    ),
  },
  ({ root, store, json, force, workers, rules, noReason }) =>
    Effect.gen(function* () {
      const repo = yield* resolveRoot(root);
      const rulesPath = resolve(Option.getOrElse(rules, () => DEFAULT_RULES));
      const reasoners = noReason
        ? []
        : yield* extname(rulesPath) === '' ? Reasoner.load(rulesPath) : Reasoner.loadFile(rulesPath);
      // Under `--json` stdout must stay one parseable document, so progress is not printed.
      const result = yield* Indexer.run({
        root: repo,
        force,
        reasoners,
        workers: Option.getOrUndefined(workers),
        onProgress: json ? undefined : (progress) => Console.log(formatProgress(progress)),
      }).pipe(Effect.provide(storeLayer(repo, store)));
      yield* emit(json, result, () =>
        [
          `${result.root}: ${result.indexed} indexed, ` +
            (result.touched > 0 ? `${result.touched} touched, ` : '') +
            `${result.unchanged} unchanged, ${result.removed} removed` +
            (result.skipped.length > 0 ? `, ${result.skipped.length} skipped` : '') +
            (noReason ? '' : `, ${result.derived} derived`),
          phaseLine('total', seconds(result.timings.totalMs)),
        ].join('\n'),
      );
    }),
).pipe(Command.withDescription('Index the repository (incremental — only files whose mtime changed).'));

const withStore = <A, E, R>(
  root: Option.Option<string>,
  store: Option.Option<string>,
  body: (store: Store.Api) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const repo = yield* resolveRoot(root);
    return yield* Effect.flatMap(Store.Store, body).pipe(Effect.provide(storeLayer(repo, store)));
  });

const files = Command.make(
  'files',
  { root: rootFlag, store: storeFlag, json: jsonFlag, lang: Flag.String('lang').pipe(Flag.optional) },
  ({ root, store, json, lang }) =>
    withStore(root, store, (api) =>
      Effect.gen(function* () {
        const found = yield* api.listFiles({ language: Option.getOrUndefined(lang) });
        yield* emit(json, found, () =>
          found.map((file) => `${file.language.padEnd(12)} ${file.path}  ${file.hash.slice(0, 8)}`).join('\n'),
        );
      }),
    ),
).pipe(Command.withDescription('List indexed files.'));

const readQuery = (query: string, fromFile: boolean): Effect.Effect<string, Store.StoreError> =>
  fromFile
    ? Effect.tryPromise({
        try: () => readFile(query, 'utf8'),
        catch: (cause) => new Store.StoreError({ message: `Cannot read query file: ${query}`, cause }),
      })
    : Effect.succeed(query);

const query = Command.make(
  'query',
  {
    query: Argument.String('sparql'),
    root: rootFlag,
    store: storeFlag,
    json: jsonFlag,
    file: Flag.Boolean('file').pipe(Flag.withDefault(false), Flag.withDescription('Read the query from a file.')),
  },
  ({ query, root, store, json, file }) =>
    withStore(root, store, (api) =>
      Effect.gen(function* () {
        const rows = yield* Effect.flatMap(readQuery(query, file), api.select);
        yield* emit(json, rows, () =>
          rows
            .map((row) =>
              Object.entries(row)
                .map(([key, value]) => `${key}=${value}`)
                .join('\t'),
            )
            .join('\n'),
        );
      }),
    ),
).pipe(Command.withDescription('Run a SPARQL SELECT.'));

const ask = Command.make(
  'ask',
  {
    query: Argument.String('sparql'),
    root: rootFlag,
    store: storeFlag,
    json: jsonFlag,
    file: Flag.Boolean('file').pipe(Flag.withDefault(false)),
  },
  ({ query, root, store, json, file }) =>
    withStore(root, store, (api) =>
      Effect.gen(function* () {
        const result = yield* Effect.flatMap(readQuery(query, file), api.ask);
        yield* emit(json, result, () => String(result));
      }),
    ),
).pipe(Command.withDescription('Run a SPARQL ASK.'));

const dump = Command.make('dump', { root: rootFlag, store: storeFlag }, ({ root, store }) =>
  withStore(root, store, (api) => Effect.flatMap(api.dump(), Console.log)),
).pipe(Command.withDescription('Serialize the graph as N3.'));

const stats = Command.make('stats', { root: rootFlag, store: storeFlag, json: jsonFlag }, ({ root, store, json }) =>
  withStore(root, store, (api) =>
    Effect.flatMap(api.stats(), (result) =>
      emit(json, result, () => `${result.dir}: ${result.files} files, ${result.quads} quads`),
    ),
  ),
).pipe(Command.withDescription('Row and quad counts.'));

const clear = Command.make('clear', { root: rootFlag, store: storeFlag }, ({ root, store }) =>
  withStore(root, store, (api) => Effect.flatMap(api.clear(), () => Console.log('Store cleared'))),
).pipe(Command.withDescription('Empty the store.'));

/** A deterministic shuffle, so a `--sample` run is repeatable by its seed. */
const sampleOf = <T>(items: readonly T[], count: number, seed: number): T[] => {
  let state = seed >>> 0 || 1;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled.slice(0, count);
};

const types = Command.make(
  'types',
  {
    files: Argument.String('file').pipe(Argument.variadic()),
    root: rootFlag,
    json: jsonFlag,
    sample: Flag.Int('sample').pipe(
      Flag.withDescription('Score a random sample of this many TypeScript files from the repository.'),
      Flag.optional,
    ),
    seed: Flag.Int('seed').pipe(Flag.withDescription('Seed for --sample (default: 1).'), Flag.optional),
    show: Flag.String('show').pipe(
      Flag.withDescription(
        'Comma-separated verdicts to list: agree, partial, unknown, disagree, skipped (default: disagree).',
      ),
      Flag.optional,
    ),
  },
  ({ files, root, json, sample, seed, show }) =>
    Effect.gen(function* () {
      const repo = yield* resolveRoot(root);
      const sampled = yield* Option.match(sample, {
        onNone: () => Effect.succeed<string[]>([]),
        onSome: (count) =>
          Effect.map(Crawler.crawl(repo), (entries) =>
            sampleOf(
              entries
                .map((entry) => entry.path)
                .filter((path) => /\.(m|c)?tsx?$/.test(path) && !path.endsWith('.d.ts'))
                .sort(),
              count,
              Option.getOrElse(seed, () => 1),
            ),
          ),
      });
      const targets = [...files.map((file) => relative(repo, resolve(file))), ...sampled];
      // Imported here: the TypeScript compiler is only for scoring, never for indexing.
      const Agreement = yield* Effect.promise(() => import('./worker/types/agreement.ts'));
      const { createResolver } = yield* Effect.promise(() => import('./worker/analyzers/resolver.ts'));
      const started = Date.now();
      const { score, findings, bound, reasons } = Agreement.compareFiles(targets, {
        root: repo,
        resolve: createResolver(repo),
      });
      const listed = new Set(Option.getOrElse(show, () => 'disagree').split(','));
      const scored = score.agree + score.partial + score.disagree;
      yield* emit(
        json,
        {
          files: targets.length,
          score,
          bound,
          reasons,
          findings: findings.filter((entry) => listed.has(entry.verdict)),
        },
        () =>
          [
            ...findings
              .filter((entry) => listed.has(entry.verdict))
              .map(
                (entry) =>
                  `${entry.verdict.padEnd(9)} ${entry.path}:${entry.line} ${entry.name}\n  mine:   ${entry.mine}\n  tsc:    ${entry.theirs}`,
              ),
            `unresolved reasons: ${reasons
              .slice(0, 20)
              .map(([reason, count]) => `${reason} ${count}`)
              .join(', ')}`,
            `${targets.length} files in ${seconds(Date.now() - started)}: ${score.agree} agree, ${score.partial} partial, ${score.unresolved} unresolved, ${score.deferred} deferred, ${score.disagree} disagree, ${score.skipped} skipped; ${bound} bound across files` +
              (scored > 0
                ? ` — ${((100 * (score.agree + score.partial)) / scored).toFixed(1)}% of answered agree`
                : ''),
          ].join('\n'),
      );
    }),
).pipe(Command.withDescription('Score the type propagator against tsc (design/TYPES.md, "Agreement harness").'));

const ontology = Command.make('ontology', { json: jsonFlag }, ({ json }) =>
  emit(json, Ontology.CONTEXT, () => JSON.stringify(Ontology.CONTEXT, null, 2)),
).pipe(Command.withDescription('Print the JSON-LD context the indexer emits.'));

//
// Workspace: the chat surface over the index. Both commands build the same layer stack, so the
// terminal and the browser are two renderers of one session rather than two implementations.
//

const providerFlag = Flag.String('provider').pipe(
  Flag.withDescription(`Model provider: ${Models.PROVIDERS.join(' | ')} (default: ollama).`),
  Flag.optional,
);

const modelFlag = Flag.String('model').pipe(
  Flag.withDescription(
    `Model name (default: ${Models.DEFAULT_OLLAMA_MODEL}, or ${Models.DEFAULT_ANTHROPIC_MODEL}); on Anthropic, ` +
      `${Models.ANTHROPIC_CHOICES.map(({ name }) => name).join(', ')} or a model id.`,
  ),
  Flag.optional,
);

const endpointFlag = Flag.String('endpoint').pipe(
  Flag.withDescription(`Ollama endpoint (default: ${Models.OLLAMA_ENDPOINT}).`),
  Flag.optional,
);

const projectFlag = Flag.String('project').pipe(
  Flag.withDescription('Project id to open (default: the one used last, or a new one).'),
  Flag.optional,
);

/**
 * Resolves the project to work in: the one named, else the one touched last, else a fresh one.
 * `--project` on an unknown id creates it, so a scripted run can pick its own name.
 */
const openProject = (requested: Option.Option<string>) =>
  Effect.gen(function* () {
    const log = yield* Log.Log;
    const id = Option.getOrUndefined(requested);
    if (id !== undefined) {
      const existing = yield* log.getProject(id);
      return existing ?? (yield* log.createProject({ id }));
    }
    const last = yield* log.lastProject();
    return last ?? (yield* log.createProject());
  });

/**
 * Resolves the flags to a model and checks a local one is actually running, so a missing Ollama is
 * reported (or replaced by Anthropic) at startup instead of by every turn.
 */
const selectModel = (provider: Option.Option<string>, model: Option.Option<string>, endpoint: Option.Option<string>) =>
  Effect.flatMap(
    Models.select({
      provider: Option.getOrUndefined(provider),
      model: Option.getOrUndefined(model),
      endpoint: Option.getOrUndefined(endpoint),
    }),
    (selection) =>
      Models.ensureAvailable(selection, {
        chosen:
          Option.isSome(provider) ||
          Option.isSome(model) ||
          Option.isSome(endpoint) ||
          process.env.CODE_INDEX_MODEL !== undefined,
      }),
  );

const workspaceLayer = (root: string, store: Option.Option<string>, model: Models.Selection) =>
  Workspace.layer({
    storeDir: storePath(root, store),
    model,
  });

const chat = Command.make(
  'chat',
  {
    root: rootFlag,
    store: storeFlag,
    project: projectFlag,
    provider: providerFlag,
    model: modelFlag,
    endpoint: endpointFlag,
    prompt: Flag.String('prompt').pipe(
      Flag.withDescription('Run one turn with this prompt and exit (how a script or a test drives the agent).'),
      Flag.optional,
    ),
  },
  ({ root, store, project, provider, model, endpoint, prompt }) =>
    Effect.gen(function* () {
      const repo = yield* resolveRoot(root);
      const selection = yield* selectModel(provider, model, endpoint);
      yield* Effect.gen(function* () {
        const opened = yield* openProject(project);
        yield* Chat.run({ projectId: opened.id, prompt: Option.getOrUndefined(prompt) });
      }).pipe(Effect.provide(workspaceLayer(repo, store, selection)));
    }),
).pipe(Command.withDescription('Chat with the index in the terminal (the headless twin of the webui).'));

const serveFlags = {
  root: rootFlag,
  store: storeFlag,
  provider: providerFlag,
  model: modelFlag,
  endpoint: endpointFlag,
  port: Flag.Int('port').pipe(Flag.withDescription('Listen port (default: 5599).'), Flag.optional),
  host: Flag.String('host').pipe(Flag.withDescription('Bind address (default: 127.0.0.1).'), Flag.optional),
  noWatch: Flag.Boolean('no-watch').pipe(
    Flag.withDefault(false),
    Flag.withDescription('Serve the index as it is, without reindexing as files change.'),
  ),
};

type ServeFlags = {
  readonly root: Option.Option<string>;
  readonly store: Option.Option<string>;
  readonly provider: Option.Option<string>;
  readonly model: Option.Option<string>;
  readonly endpoint: Option.Option<string>;
  readonly port: Option.Option<number>;
  readonly host: Option.Option<string>;
  readonly noWatch: boolean;
};

const serveHandler = ({ root, store, provider, model, endpoint, port, host, noWatch }: ServeFlags) =>
  Effect.gen(function* () {
    const repo = yield* resolveRoot(root);
    const selection = yield* selectModel(provider, model, endpoint);
    // Imported here rather than at the top: `serve` pulls Vite and the whole dev-server
    // machinery in, and none of the other commands should pay for it.
    const Server = yield* Effect.promise(() => import('./workspace/Server.ts'));
    yield* Server.run({
      root: repo,
      port: Option.getOrUndefined(port),
      host: Option.getOrUndefined(host),
      model: selection,
      watch: noWatch ? undefined : { storeDir: storePath(repo, store), rules: DEFAULT_RULES },
    }).pipe(Effect.provide(workspaceLayer(repo, store, selection)));
  });

const serve = Command.make('serve', serveFlags, serveHandler).pipe(
  Command.withDescription('Start the web UI (also what a bare `code-index` does).'),
);

const VERSION = '0.11.1';

const mcp = Command.make('mcp', { root: rootFlag, store: storeFlag }, ({ root, store }) =>
  Effect.gen(function* () {
    const repo = yield* resolveRoot(root);
    // Imported here: only this command needs the MCP server and its protocol schemas.
    const Server = yield* Effect.promise(() => import('./mcp/Server.ts'));
    return yield* Server.run({
      dir: storePath(repo, store),
      version: VERSION,
    });
  }),
).pipe(Command.withDescription('Serve the index read-only over MCP on stdio (Claude Code, Claude Desktop).'));

/**
 * The root command carries `serve`'s flags and handler, which is what makes the webserver the
 * default: `code-index` with no subcommand starts it, and `code-index serve` is the same thing
 * spelled out.
 */
export const command = Command.make('code-index', serveFlags, serveHandler).pipe(
  Command.withDescription('Index a codebase into SQLite + RDF (DEUS ontology), and reason about it in a browser.'),
  Command.withSubcommands([
    serve,
    chat,
    index,
    files,
    query,
    ask,
    dump,
    stats,
    clear,
    ontology,
    types,
    mcp,
    IssueCli.command,
    ThreadsCli.command,
    DesignCli.command,
  ]),
);

/** Runs one command; `Layer.launch` is not involved — every command opens and closes its own store. */
export const run = Command.runWith(command, { version: VERSION });
