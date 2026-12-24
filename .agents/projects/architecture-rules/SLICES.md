# Slices

A slice is a named group of packages with a fixed list of slices it may depend on. Every package belongs to exactly one slice.

There are 19 slices for 404 moon projects. The central rule: product code depends on `core-api`, never on an implementation. Implementations are grouped by the runtime they serve, and `plugin-host` binds the two.

This is a target. 177 production dependencies break it today: 136 are plugins that use an implementation directly, and 41 are other edges. Nothing is enforced yet.

## Rules

1. A package may depend on its own slice and on the slices listed for it. The lists are not transitive.
2. Every slice may use `common`, and every slice after `tooling` may use `tooling`. The table leaves them out.
3. `plugin-core`, `plugin-features` and `plugin-integrations` never depend on a `runtime-*` slice. They reach an implementation only through a service or capability that `plugin-host` provides.
4. `core-api` depends on nothing but `common` and `tooling`.

## Relationships

Slices are in dependency order: each one depends only on slices above it.

| Slice | Packages | May depend on |
| --- | ---: | --- |
| [`common`](#common) | 41 | – |
| [`tooling`](#tooling) | 22 | – |
| [`core-api`](#core-api) | 16 | – |
| [`ai`](#ai) | 15 | `core-api` |
| [`runtime-shared`](#runtime-shared) | 29 | `core-api`, `ai` |
| [`runtime-worker`](#runtime-worker) | 1 | `core-api`, `ai`, `runtime-shared` |
| [`ui`](#ui) | 34 | – |
| [`ui-echo`](#ui-echo) | 38 | `core-api`, `ai`, `ui` |
| [`runtime-tab`](#runtime-tab) | 7 | `core-api`, `ai`, `runtime-shared`, `runtime-worker`, `ui`, `ui-echo` |
| [`app-framework`](#app-framework) | 4 | `core-api`, `ai`, `ui`, `ui-echo` |
| [`runtime-workerd`](#runtime-workerd) | 5 | `core-api`, `ai`, `runtime-shared`, `app-framework` |
| [`plugin-host`](#plugin-host) | 2 | `core-api`, `ai`, `runtime-shared`, `runtime-worker`, `ui`, `ui-echo`, `runtime-tab`, `app-framework`, `runtime-workerd` |
| [`plugin-core`](#plugin-core) | 22 | `core-api`, `ai`, `ui`, `ui-echo`, `app-framework`, `plugin-host` |
| [`plugin-features`](#plugin-features) | 55 | `core-api`, `ai`, `ui`, `ui-echo`, `app-framework`, `plugin-host`, `plugin-core` |
| [`plugin-integrations`](#plugin-integrations) | 38 | `core-api`, `ai`, `ui`, `ui-echo`, `app-framework`, `plugin-host`, `plugin-core`, `plugin-features` |
| [`plugin-shell`](#plugin-shell) | 21 | everything above |
| [`runtime-cli`](#runtime-cli) | 3 | everything above |
| [`testing`](#testing) | 31 | everything above |
| [`apps`](#apps) | 20 | everything above |

## Members

### common

Domain-free utilities, Node polyfills and vendored forks.

`async`, `av`, `context`, `crx-protocol`, `crypto`, `datalog`, `debug`, `display-name`, `effect`, `effect-atom-solid`, `effect-zod`, `errors`, `graph`, `hypercore`, `i18n`, `invariant`, `keys`, `lock-file`, `log`, `log-store-idb`, `markdown`, `merkle-search-tree`, `node-std`, `permission`, `phoenix`, `process`, `progress`, `random`, `random-access-storage`, `sql-sqlite`, `timeframe`, `tracing`, `typings`, `util`, `vendor-hypercore`, `vendor-hyperformula`, `vendor-kbn-handlebars`, `vendor-quickjs`, `web-context`, `web-context-react`, `web-context-solid`

### tooling

Build and lint plugins, codegen, test helpers, codebase introspection. Mostly used from `devDependencies`.

`codemorph`, `deus`, `dx-tools`, `dx-trace-imports`, `esbuild-plugins`, `eslint-plugin-rules`, `fixtures`, `introspect`, `introspect-mcp`, `introspect-tools`, `lockfile-explorer`, `moon-dependency-closure`, `perf-harness`, `protobuf-test`, `test-utils`, `toolbox`, `vite-plugin-icons`, `vite-plugin-import-source`, `vite-plugin-log`, `vite-plugin-module-url`, `vite-plugin-shutdown`, `x`

### core-api

The contracts product code is written against: `echo`, `echo-memory`, `halo` and `compute`, plus the schema and protocol packages their signatures need. No storage, network or process implementation.

`ai`, `blob`, `compute`, `echo`, `echo-memory`, `echo-panproto`, `echo-protocol`, `echo-query`, `halo`, `link`, `operation`, `pipeline`, `protocols`, `schema`, `types`, `versioning`

### ai

Assistant sessions, skills, conductor, extraction and ingestion pipelines. Written against `core-api`.

`assistant`, `assistant-toolkit`, `brain`, `compute-hyperformula`, `conductor`, `crawler`, `extractor`, `extractor-lib`, `mcp-client`, `nlp`, `pipeline-discord`, `pipeline-email`, `pipeline-rdf`, `pipeline-support`, `pipeline-transcription`

### runtime-shared

Implementation of the APIs that more than one runtime uses: ECHO client and host, storage, mesh, credentials, process manager, agent runtime, EDGE client.

`agent-code-mode`, `agent-runtime`, `client-protocol`, `compute-runtime`, `config`, `credentials`, `echo-client`, `echo-doc`, `echo-host`, `echo-memory-sqlite`, `echo-native`, `echo-sqlite`, `edge-client`, `feed`, `feed-store`, `index-core`, `keyring`, `mcp-server`, `messaging`, `network-manager`, `rpc`, `rpc-tunnel`, `sparql-sqlite`, `teleport`, `teleport-extension-automerge-replicator`, `teleport-extension-gossip`, `teleport-extension-replicator`, `websocket-rpc`, `worker-framework`

### runtime-worker

What runs in the browser worker: the client services.

`client-services`

### ui

Theme, primitives and presentational components. No ECHO.

`brand`, `lit-grid`, `lit-ui`, `react-error-boundary`, `react-focus`, `react-hooks`, `react-list`, `react-ui`, `react-ui-attention`, `react-ui-audio`, `react-ui-calendar`, `react-ui-components`, `react-ui-dashboard`, `react-ui-debug`, `react-ui-diagram`, `react-ui-dnd`, `react-ui-experimental`, `react-ui-gameboard`, `react-ui-geo`, `react-ui-graph`, `react-ui-html`, `react-ui-list`, `react-ui-masonry`, `react-ui-pickers`, `react-ui-plot`, `react-ui-syntax-highlighter`, `react-ui-terminal`, `react-ui-virtual`, `solid-ui`, `solid-ui-geo`, `ui`, `ui-icons`, `ui-theme`, `ui-types`

### ui-echo

Components and hooks that bind to the core APIs: editors, forms, tables, menus, chat.

`animation`, `app-graph`, `diagram`, `echo-react`, `echo-solid`, `halo-react`, `react-ui-animation`, `react-ui-assistant`, `react-ui-board`, `react-ui-canvas`, `react-ui-canvas-compute`, `react-ui-canvas-editor`, `react-ui-card`, `react-ui-chat`, `react-ui-document`, `react-ui-editor`, `react-ui-explorer`, `react-ui-feed`, `react-ui-form`, `react-ui-grid`, `react-ui-grid-layout`, `react-ui-introspect`, `react-ui-markdown`, `react-ui-mcp`, `react-ui-menu`, `react-ui-mosaic`, `react-ui-query`, `react-ui-rdf`, `react-ui-search`, `react-ui-slides`, `react-ui-table`, `react-ui-task`, `react-ui-thread`, `react-ui-trace`, `react-ui-transcription`, `scene`, `ui-editor`, `ui-template`

### runtime-tab

What runs in the browser tab: the client, its React bindings, the shell and observability.

`client`, `halo-adapter-client`, `migrations`, `observability`, `react-client`, `react-edge-client`, `shell`

### app-framework

Plugin manager, capabilities, surfaces and the conventions plugins share.

`app-framework`, `app-solid`, `app-toolkit`, `cli-util`

### runtime-workerd

What runs in or deploys to Cloudflare workers: function and plugin hosts, the sync worker.

`echo-sync-worker`, `edge-compute`, `functions-runtime-cloudflare`, `functions-simulator-cloudflare`, `plugin-host-cloudflare`

### plugin-host

The only product plugins that may see a runtime. They bind the core APIs to an implementation.

`plugin-client`, `plugin-observability`

### plugin-core

Base plugins that others extend: space, layout, markdown, files, tasks, connectors, routines.

`plugin-attention`, `plugin-connector`, `plugin-crx`, `plugin-deck`, `plugin-file`, `plugin-file-system`, `plugin-graph`, `plugin-markdown`, `plugin-ontology`, `plugin-preview`, `plugin-progress`, `plugin-registry`, `plugin-review`, `plugin-routine`, `plugin-search`, `plugin-settings`, `plugin-space`, `plugin-status-bar`, `plugin-tasks`, `plugin-testing`, `plugin-theme`, `plugin-transcription`

### plugin-features

Product features: assistant, comms, data views, drawing, projects, media, games.

`plugin-agent`, `plugin-animator`, `plugin-assistant`, `plugin-blogger`, `plugin-board`, `plugin-bookmarks`, `plugin-brain`, `plugin-budget`, `plugin-calls`, `plugin-canvas`, `plugin-chess`, `plugin-code`, `plugin-code-graph`, `plugin-commerce`, `plugin-conductor`, `plugin-crm`, `plugin-doctor`, `plugin-excalidraw`, `plugin-explorer`, `plugin-finance`, `plugin-game`, `plugin-handpan`, `plugin-illustrator`, `plugin-inbox`, `plugin-kanban`, `plugin-library`, `plugin-lingo`, `plugin-magazine`, `plugin-map`, `plugin-map-solid`, `plugin-meeting`, `plugin-meeting-recorder`, `plugin-mermaid`, `plugin-messenger`, `plugin-pipeline`, `plugin-presenter`, `plugin-projects`, `plugin-recorder`, `plugin-sandbox`, `plugin-sequencer`, `plugin-sheet`, `plugin-sidekick`, `plugin-stack`, `plugin-ste`, `plugin-studio`, `plugin-table`, `plugin-terra`, `plugin-thread`, `plugin-tldraw`, `plugin-trip`, `plugin-uml`, `plugin-video`, `plugin-viewport`, `plugin-voxel`, `plugin-zen`

### plugin-integrations

Adapters to external services and devices.

`plugin-apify`, `plugin-apis-guru`, `plugin-atproto`, `plugin-bitcoin`, `plugin-bluesky`, `plugin-chess-com`, `plugin-claude`, `plugin-cloudflare`, `plugin-cloudflare-ai`, `plugin-cloudflare-os`, `plugin-deepseek`, `plugin-discord`, `plugin-duffel`, `plugin-edgar`, `plugin-ethereum`, `plugin-freeq`, `plugin-github`, `plugin-google`, `plugin-heygen`, `plugin-higgsfield`, `plugin-ibkr`, `plugin-ideogram`, `plugin-iroh-beacon`, `plugin-jmap`, `plugin-lametric`, `plugin-lighthouse`, `plugin-linear`, `plugin-modelcontextprotocol`, `plugin-osrm`, `plugin-payments`, `plugin-s3`, `plugin-slack`, `plugin-stream-deck`, `plugin-trello`, `plugin-typefully`, `plugin-typesafe`, `plugin-wnfs`, `plugin-yahoo`

### plugin-shell

Application chrome, native hosts, onboarding, and developer plugins and panels.

`autocue`, `devtools`, `devtools-extension`, `plugin-autocue`, `plugin-compute-samples`, `plugin-debug`, `plugin-dev-shell`, `plugin-devtools`, `plugin-inspector`, `plugin-mobile`, `plugin-native`, `plugin-navtree`, `plugin-onboarding`, `plugin-pwa`, `plugin-qa`, `plugin-sample`, `plugin-script`, `plugin-spotlight`, `plugin-support`, `plugin-template`, `plugin-transformer`

### runtime-cli

What runs in the terminal: the CLI, the Claude SDK host and the plugin builder.

`agent-claude`, `cli`, `plugin-builder`

### testing

Storybooks, end-to-end suites, evals and benchmarks.

`assistant-e2e`, `assistant-evals`, `blade-runner`, `client-e2e`, `composer-e2e`, `echo-client-e2e`, `echo-generator`, `env-tests`, `functions-testing`, `halo-e2e`, `proto-guard`, `rpc-tunnel-e2e`, `stories-agent`, `stories-assistant`, `stories-brain`, `stories-compute`, `stories-echo`, `stories-finance`, `stories-inbox`, `stories-lens`, `stories-meeting`, `stories-projects`, `stories-services`, `stories-support`, `storybook-addon-logger`, `storybook-lit`, `storybook-react`, `storybook-solid`, `storybook-testing`, `storybook-utils`, `teleport-e2e`

### apps

Shipped applications, bots, examples, internal tools and docs.

`code-index`, `code-index-native`, `composer-app`, `composer-crx`, `composer-stream-deck`, `discord-bot`, `docs`, `drawing`, `drawing-app`, `echo-sqlite-demo`, `examples`, `mdl-language-server`, `ner`, `session-board`, `tasks`, `testbench-app`, `todomvc`, `tree-sitter-mdl`, `vscode-impl-fold`, `vscode-mdl`

## Core API

`echo`, `echo-memory`, `halo` and `compute` are the APIs. The other members are there because the APIs depend on them, directly or through each other, or are thin additions to them (`echo-query`, `operation`, `versioning`). `ai` is the weakest fit: `compute` depends on it, but it also holds model resolvers, which are implementation.

React bindings to the APIs (`echo-react`, `halo-react`) are in `ui-echo`, so `core-api` stays free of UI frameworks.

## Packages that span runtimes

Grouping by runtime works only as far as packages are split by runtime. These hold code for several and are placed by their main use:

| Package | Slice | Also contains |
| --- | --- | --- |
| `client` | `runtime-tab` | Dedicated, coordinator and OPFS worker entry points, and a local mode the CLI can use |
| `compute-runtime` | `runtime-shared` | Node and Tauri machine implementations |
| `agent-code-mode` | `runtime-shared` | Browser worker and workerd entry points |
| `edge-compute` | `runtime-workerd` | Deploy and remote-control code that runs outside workerd |

## Plugins that use an implementation

136 edges. This is the migration backlog for rule 3.

| Implementation | Plugins | What they use | Where it should come from |
| --- | ---: | --- | --- |
| `edge-client` | 28 | `proxyFetchLegacy`, `EdgeHttpClient` | An HTTP proxy service contract in `core-api` |
| `react-client` | 25 | `useClient`, `Space`, `getSpace` | Hooks over `echo` and `halo` in `ui-echo` |
| `client` | 20 | `ClientService`, `Client`, `Space` | `halo` and `echo` services, provided by `plugin-client` |
| `echo-doc` | 14 | `Doc` accessor | Move the `Doc` accessor into `echo` |
| `echo-client` | 11 | Text cursors and ranges, `updateText` | Move text cursors into `echo` |
| `config` | 10 | `ConfigService`, `getEnvString`, EDGE endpoints | A config capability from `plugin-host` |
| `compute-runtime` | 9 | `withAuthorization`, `ProcessManager`, `RemoteProcessManager` | Service tags in `compute` |
| `client-protocol` | 5 | `SpaceProperties`, profile paths | Move `SpaceProperties` into `halo` or `types` |
| `agent-runtime` | 4 | Mostly the `MakeTurnProducer` and session types | A service contract in `compute` |
| `edge-compute` | 3 | Function deploy and remote process control | Remote process and deploy contracts in `compute` |

By package:

- `edge-client`: `plugin-agent`, `plugin-apify`, `plugin-apis-guru`, `plugin-assistant`, `plugin-bookmarks`, `plugin-chess-com`, `plugin-claude`, `plugin-cloudflare`, `plugin-cloudflare-ai`, `plugin-commerce`, `plugin-connector`, `plugin-crm`, `plugin-discord`, `plugin-duffel`, `plugin-edgar`, `plugin-heygen`, `plugin-higgsfield`, `plugin-ibkr`, `plugin-ideogram`, `plugin-modelcontextprotocol`, `plugin-payments`, `plugin-registry`, `plugin-routine`, `plugin-sandbox`, `plugin-typefully`, `plugin-typesafe`, `plugin-video`, `plugin-yahoo`
- `react-client`: `plugin-assistant`, `plugin-atproto`, `plugin-calls`, `plugin-canvas`, `plugin-code`, `plugin-connector`, `plugin-crm`, `plugin-discord`, `plugin-file`, `plugin-file-system`, `plugin-github`, `plugin-library`, `plugin-markdown`, `plugin-projects`, `plugin-review`, `plugin-routine`, `plugin-search`, `plugin-sheet`, `plugin-space`, `plugin-status-bar`, `plugin-table`, `plugin-tasks`, `plugin-thread`, `plugin-transcription`, `plugin-wnfs`
- `client`: `plugin-agent`, `plugin-assistant`, `plugin-blogger`, `plugin-brain`, `plugin-calls`, `plugin-claude`, `plugin-code`, `plugin-connector`, `plugin-file-system`, `plugin-finance`, `plugin-inbox`, `plugin-markdown`, `plugin-meeting`, `plugin-messenger`, `plugin-registry`, `plugin-routine`, `plugin-sheet`, `plugin-space`, `plugin-transcription`, `plugin-wnfs`
- `echo-doc`: `plugin-bookmarks`, `plugin-code`, `plugin-excalidraw`, `plugin-github`, `plugin-inbox`, `plugin-markdown`, `plugin-presenter`, `plugin-projects`, `plugin-review`, `plugin-routine`, `plugin-sheet`, `plugin-tasks`, `plugin-tldraw`, `plugin-video`
- `echo-client`: `plugin-assistant`, `plugin-code`, `plugin-discord`, `plugin-file-system`, `plugin-inbox`, `plugin-markdown`, `plugin-projects`, `plugin-review`, `plugin-space`, `plugin-tasks`, `plugin-trip`
- `config`: `plugin-assistant`, `plugin-atproto`, `plugin-bluesky`, `plugin-calls`, `plugin-crm`, `plugin-discord`, `plugin-finance`, `plugin-google`, `plugin-sandbox`, `plugin-transcription`
- `compute-runtime`: `plugin-assistant`, `plugin-budget`, `plugin-claude`, `plugin-google`, `plugin-jmap`, `plugin-progress`, `plugin-routine`, `plugin-s3`, `plugin-transcription`
- `client-protocol`: `plugin-markdown`, `plugin-messenger`, `plugin-ontology`, `plugin-registry`, `plugin-space`
- `agent-runtime`: `plugin-assistant`, `plugin-claude`, `plugin-cloudflare-os`, `plugin-routine`
- `edge-compute`: `plugin-claude`, `plugin-connector`, `plugin-routine`
- `halo-adapter-client`: `plugin-kanban`, `plugin-review`
- `observability`: `plugin-assistant`, `plugin-review`
- `mcp-server`: `plugin-claude`
- `migrations`: `plugin-space`
- `shell`: `plugin-space`

## Other production violations

41 edges.

| Package | Depends on | Slices | Note |
| --- | --- | --- | --- |
| `schema` | `echo-client` | `core-api` → `runtime-shared` | Tests only. Move to `devDependencies`. |
| `types` | `echo-client` | `core-api` → `runtime-shared` | Tests only. Move to `devDependencies`. |
| `versioning` | `echo-client` | `core-api` → `runtime-shared` | `checkoutVersion` belongs behind `echo`. |
| `assistant` | `compute-runtime`, `echo-client`, `echo-doc` | `ai` → `runtime-shared` | Depends on process, database and document implementations. Needs contracts in `compute` and `echo`. |
| `assistant-toolkit` | `agent-runtime`, `client-protocol`, `compute-runtime`, `edge-client`, `app-toolkit`, `react-ui`, `ui-theme` | `ai` → `runtime-shared`, `ui`, `app-framework` | Mixed. `react-ui` and `client-protocol` are used only by tests and `ui-theme` has no import; the others need a contract in `core-api` or a move. |
| `compute-hyperformula` | `client` | `ai` → `runtime-tab` | Uses the client `Space` type. Take an ECHO database instead. |
| `conductor` | `echo-client` | `ai` → `runtime-shared` | Needs a contract in `echo`. |
| `pipeline-rdf` | `sparql-sqlite` | `ai` → `runtime-shared` | Take the store as a service. |
| `react-ui-canvas-compute` | `app-framework`, `app-toolkit`, `react-client` | `ui-echo` → `runtime-tab`, `app-framework` | Conductor UI. Move into `plugin-conductor`. |
| `react-ui-document` | `echo-doc` | `ui-echo` → `runtime-shared` | Needs `Doc` in `echo`. |
| `react-ui-form` | `echo-doc` | `ui-echo` → `runtime-shared` | Needs `Doc` in `echo`. |
| `react-ui-trace` | `react-client`, `compute-runtime` | `ui-echo` → `runtime-shared`, `runtime-tab` | Take an ECHO database and the trace types from `compute`. |
| `ui-editor` | `client`, `echo-client`, `echo-doc` | `ui-echo` → `runtime-shared`, `runtime-tab` | `client` has no import. The rest needs `Doc` and text cursors in `echo`. |
| `app-framework` | `compute-runtime`, `edge-client` | `app-framework` → `runtime-shared` | Take the process manager and EDGE client as services. |
| `app-toolkit` | `client`, `migrations`, `react-client`, `client-protocol`, `config`, `credentials`, `edge-client` | `app-framework` → `runtime-shared`, `runtime-tab` | The widest leak: plugins that use it get the client transitively. Replace with `echo` and `halo`. |
| `cli-util` | `client`, `edge-client` | `app-framework` → `runtime-shared`, `runtime-tab` | Connects to a client. Split the runtime part into `runtime-cli`. |
| `edge-compute` | `client` | `runtime-workerd` → `runtime-tab` | Mixes deploy code and worker code. Split it. |
| `plugin-assistant` | `devtools` | `plugin-features` → `plugin-shell` | Move `InvocationTraceContainer` to `ui-echo`. |
| `plugin-calls` | `devtools` | `plugin-features` → `plugin-shell` | Move `JsonView` and `StatCard` to `ui`. |
| `plugin-code` | `plugin-github` | `plugin-features` → `plugin-integrations` | Invert through a capability. |

The notes come from a search of import statements, so confirm them before removing a dependency.

## Dev dependencies

163 dev dependencies also cross these lines, mostly tests and stories that start a real client or database. The proposal is to exempt them: a test has to run against some implementation.

## Enforcement

Moon's `constraints.tagRelationships` can express these rules with one tag per project, but tested on moon 2.6.9 it checks dev dependencies like production ones, and a violation fails project graph generation. With this backlog, use a script that reads the package manifests, ignores dev dependencies, and carries a baseline of known violations that can only shrink.

## Not covered

These are not moon projects: `vscode-extension`, `discord-worker`, `beast`, `vite-plugin-log-example`, the `composer-forensics` scripts, `templates/typescript`, and package fixtures under `__fixtures__`.
