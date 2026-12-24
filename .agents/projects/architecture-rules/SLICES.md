# Slices

A slice is a named group of packages with a fixed list of slices it may depend on. Every package belongs to exactly one slice.

Audited at `7c72daffaeb`: 404 moon projects in 44 slices. The allowed relationships form a graph with no cycles. 27 production dependencies break them today and are listed below. Nothing is enforced yet.

## Rules

1. A package may depend on packages in its own slice and in the slices listed for it. The lists are not transitive: a slice that is not listed is not allowed.
2. Four slices are **universal**: `vendor`, `common`, `build` and `test-support`. Every slice after them may use them, so the tables leave them out. `build` and `test-support` are for `devDependencies` only.
3. **Platform slices** are the 23 slices from `memory` to `edge-host`. **Plugin slices** are the 12 whose names start with `plugin-`.
4. A new package joins the lowest slice that allows what it needs.
5. A plugin that others need as a base moves to `plugin-platform`. Product plugins never import an integration; they go through a capability.

## Relationships

Slices are in dependency order: each one depends only on slices above it.

| Slice | Packages | May depend on |
| --- | ---: | --- |
| [`vendor`](#vendor) | 5 | nothing |
| [`common`](#common) | 36 | `vendor` |
| [`build`](#build) | 15 | `vendor`, `common` |
| [`test-support`](#test-support) | 3 | `vendor`, `common` |
| [`memory`](#memory) | 4 | only the universal slices |
| [`protocols`](#protocols) | 1 | `memory` |
| [`credentials`](#credentials) | 3 | `protocols` |
| [`mesh`](#mesh) | 10 | `protocols`, `credentials` |
| [`echo`](#echo) | 7 | `protocols` |
| [`echo-engine`](#echo-engine) | 8 | `protocols`, `mesh`, `echo` |
| [`model`](#model) | 5 | `echo` |
| [`compute`](#compute) | 6 | `protocols`, `mesh`, `echo`, `echo-engine`, `model` |
| [`assistant`](#assistant) | 7 | `protocols`, `mesh`, `echo`, `echo-engine`, `model`, `compute` |
| [`pipelines`](#pipelines) | 9 | `memory`, `echo`, `model`, `compute` |
| [`client`](#client) | 10 | `memory`, `protocols`, `credentials`, `mesh`, `echo`, `echo-engine`, `model`, `compute` |
| [`ui-theme`](#ui-theme) | 4 | only the universal slices |
| [`graphics`](#graphics) | 3 | `echo`, `ui-theme` |
| [`ui-primitives`](#ui-primitives) | 10 | `ui-theme` |
| [`app-graph`](#app-graph) | 1 | `echo`, `ui-theme` |
| [`ui-components`](#ui-components) | 22 | `ui-theme`, `graphics`, `ui-primitives` |
| [`ui-data`](#ui-data) | 18 | `protocols`, `echo`, `model`, `ui-theme`, `graphics`, `ui-primitives`, `app-graph`, `ui-components` |
| [`reflect`](#reflect) | 4 | only the universal slices |
| [`ui-domain`](#ui-domain) | 11 | `memory`, `echo`, `model`, `compute`, `pipelines`, `ui-theme`, `graphics`, `ui-primitives`, `ui-components`, `ui-data`, `reflect` |
| [`client-ui`](#client-ui) | 3 | `protocols`, `mesh`, `echo`, `client`, `ui-theme`, `ui-primitives`, `ui-components` |
| [`app-framework`](#app-framework) | 1 | `protocols`, `mesh`, `echo`, `compute`, `ui-theme`, `ui-primitives` |
| [`app-toolkit`](#app-toolkit) | 3 | `protocols`, `credentials`, `mesh`, `echo`, `model`, `compute`, `client`, `ui-theme`, `ui-primitives`, `app-graph`, `ui-components`, `ui-data`, `client-ui`, `app-framework` |
| [`edge-host`](#edge-host) | 5 | `protocols`, `mesh`, `echo`, `echo-engine`, `model`, `compute`, `client`, `app-framework`, `app-toolkit` |
| [`devtools`](#devtools) | 2 | `protocols`, `mesh`, `echo`, `echo-engine`, `model`, `compute`, `assistant`, `client`, `ui-theme`, `ui-primitives`, `ui-components`, `ui-data`, `ui-domain`, `client-ui`, `app-framework`, `app-toolkit` |
| [`plugin-core`](#plugin-core) | 15 | **all platform slices** |
| [`plugin-platform`](#plugin-platform) | 9 | **all platform slices**, `plugin-core` |
| [`plugin-assistant`](#plugin-assistant) | 6 | **all platform slices**, `plugin-core`, `plugin-platform` |
| [`plugin-comms`](#plugin-comms) | 6 | **all platform slices**, `plugin-core`, `plugin-platform` |
| [`plugin-data`](#plugin-data) | 10 | **all platform slices**, `plugin-core`, `plugin-platform` |
| [`plugin-drawing`](#plugin-drawing) | 8 | **all platform slices**, `plugin-core`, `plugin-platform` |
| [`plugin-work`](#plugin-work) | 6 | **all platform slices**, `plugin-core`, `plugin-platform`, `plugin-assistant`, `plugin-comms` |
| [`plugin-media`](#plugin-media) | 5 | **all platform slices**, `plugin-core`, `plugin-platform`, `plugin-work` |
| [`plugin-apps`](#plugin-apps) | 14 | **all platform slices**, `plugin-core`, `plugin-platform`, `plugin-comms`, `plugin-data` |
| [`plugin-integrations`](#plugin-integrations) | 38 | **all platform slices**, `plugin-core`, `plugin-platform`, `plugin-assistant`, `plugin-comms`, `plugin-data`, `plugin-work`, `plugin-media`, `plugin-apps` |
| [`plugin-shell`](#plugin-shell) | 7 | **all platform slices**, `plugin-core`, `plugin-platform`, `plugin-assistant`, `plugin-comms`, `plugin-data`, `plugin-drawing`, `plugin-work`, `plugin-media`, `plugin-apps`, `plugin-integrations` |
| [`plugin-dev`](#plugin-dev) | 12 | **all platform slices**, `devtools`, `plugin-core`, `plugin-platform`, `plugin-assistant`, `plugin-comms`, `plugin-data`, `plugin-drawing`, `plugin-work`, `plugin-media`, `plugin-apps`, `plugin-integrations` |
| [`tools`](#tools) | 7 | **all platform slices**, `plugin-core`, `plugin-drawing` |
| [`testing`](#testing) | 31 | **all platform slices**, **all plugin slices**, `devtools`, `tools` |
| [`apps`](#apps) | 13 | **all platform slices**, **all plugin slices**, `devtools`, `tools` |
| [`docs`](#docs) | 1 | **all platform slices**, **all plugin slices**, `devtools`, `tools`, `testing`, `apps` |

## Members

### Universal

#### vendor

Vendored third-party forks and Node polyfills. No DXOS concepts.

`node-std`, `vendor-hypercore`, `vendor-hyperformula`, `vendor-kbn-handlebars`, `vendor-quickjs`

#### common

Domain-free utilities: logging, async, Effect helpers, keys, errors, storage adapters.

`async`, `av`, `context`, `crx-protocol`, `crypto`, `datalog`, `debug`, `display-name`, `effect`, `effect-atom-solid`, `effect-zod`, `errors`, `graph`, `hypercore`, `i18n`, `invariant`, `keys`, `lock-file`, `log`, `log-store-idb`, `markdown`, `merkle-search-tree`, `permission`, `phoenix`, `process`, `progress`, `random`, `random-access-storage`, `sql-sqlite`, `timeframe`, `tracing`, `typings`, `util`, `web-context`, `web-context-react`, `web-context-solid`

#### build

Compilers, bundler and lint plugins, codegen. Dev-time only.

`codemorph`, `dx-tools`, `dx-trace-imports`, `esbuild-plugins`, `eslint-plugin-rules`, `lockfile-explorer`, `moon-dependency-closure`, `protobuf-test`, `toolbox`, `vite-plugin-icons`, `vite-plugin-import-source`, `vite-plugin-log`, `vite-plugin-module-url`, `vite-plugin-shutdown`, `x`

#### test-support

Helpers and fixtures that any package may use in tests.

`fixtures`, `perf-harness`, `test-utils`

### Platform

#### memory

Fact store, Datalog rules and SPARQL engine. Independent of ECHO.

`brain`, `echo-memory`, `echo-memory-sqlite`, `sparql-sqlite`

#### protocols

Wire and storage protocol definitions.

`protocols`

#### credentials

Keys, credential chains and the signed feed store they protect.

`credentials`, `feed-store`, `keyring`

#### mesh

Peer transport, RPC, signaling and the EDGE client.

`edge-client`, `messaging`, `network-manager`, `rpc`, `rpc-tunnel`, `teleport`, `teleport-extension-automerge-replicator`, `teleport-extension-gossip`, `teleport-extension-replicator`, `websocket-rpc`

#### echo

Public ECHO API: objects, schema, queries, refs, blobs, framework bindings. What product code uses.

`blob`, `echo`, `echo-panproto`, `echo-protocol`, `echo-query`, `echo-react`, `echo-solid`

#### echo-engine

ECHO implementation: client, host, storage, indexing, replication, CRDT documents.

`echo-client`, `echo-doc`, `echo-host`, `echo-native`, `echo-sqlite`, `echo-sync-worker`, `feed`, `index-core`

#### model

Shared schemas and base object types, plus generic pipeline and cursor primitives.

`link`, `pipeline`, `schema`, `types`, `versioning`

#### compute

Operations, processes, tool calling, AI model access and their runtime.

`ai`, `compute`, `compute-hyperformula`, `compute-runtime`, `mcp-client`, `operation`

#### assistant

Agent sessions, toolkits, code mode, conductor and the MCP server.

`agent-claude`, `agent-code-mode`, `agent-runtime`, `assistant`, `assistant-toolkit`, `conductor`, `mcp-server`

#### pipelines

Extraction, crawling and domain ingestion pipelines.

`crawler`, `extractor`, `extractor-lib`, `nlp`, `pipeline-discord`, `pipeline-email`, `pipeline-rdf`, `pipeline-support`, `pipeline-transcription`

#### client

The client SDK: config, services, HALO identity, migrations, observability.

`client`, `client-protocol`, `client-services`, `config`, `halo`, `halo-adapter-client`, `halo-react`, `migrations`, `observability`, `worker-framework`

#### ui-theme

Design tokens, theme, icons and shared UI types. No components.

`brand`, `ui-icons`, `ui-theme`, `ui-types`

#### graphics

Headless scene, diagram and animation models.

`animation`, `diagram`, `scene`

#### ui-primitives

Base components and hooks, for React, Solid and Lit.

`lit-grid`, `lit-ui`, `react-error-boundary`, `react-focus`, `react-hooks`, `react-list`, `react-ui`, `solid-ui`, `solid-ui-geo`, `ui`

#### app-graph

Headless graph of app nodes and actions. Its own slice so it stays free of React components.

`app-graph`

#### ui-components

Presentational components. Props in, events out; no ECHO.

`react-ui-animation`, `react-ui-attention`, `react-ui-audio`, `react-ui-calendar`, `react-ui-components`, `react-ui-dashboard`, `react-ui-debug`, `react-ui-diagram`, `react-ui-dnd`, `react-ui-experimental`, `react-ui-explorer`, `react-ui-gameboard`, `react-ui-geo`, `react-ui-graph`, `react-ui-html`, `react-ui-list`, `react-ui-masonry`, `react-ui-pickers`, `react-ui-plot`, `react-ui-syntax-highlighter`, `react-ui-terminal`, `react-ui-virtual`

#### ui-data

Components that bind to ECHO objects, schemas or the action graph: editors, forms, tables, menus.

`react-ui-board`, `react-ui-canvas`, `react-ui-canvas-editor`, `react-ui-card`, `react-ui-document`, `react-ui-editor`, `react-ui-form`, `react-ui-grid`, `react-ui-grid-layout`, `react-ui-markdown`, `react-ui-menu`, `react-ui-mosaic`, `react-ui-query`, `react-ui-search`, `react-ui-slides`, `react-ui-table`, `ui-editor`, `ui-template`

#### reflect

Introspection of the codebase and `.mdl` specs.

`deus`, `introspect`, `introspect-mcp`, `introspect-tools`

#### ui-domain

Components for one product domain: chat, tasks, threads, traces.

`react-ui-assistant`, `react-ui-canvas-compute`, `react-ui-chat`, `react-ui-feed`, `react-ui-introspect`, `react-ui-mcp`, `react-ui-rdf`, `react-ui-task`, `react-ui-thread`, `react-ui-trace`, `react-ui-transcription`

#### client-ui

React bindings and the identity shell for the client.

`react-client`, `react-edge-client`, `shell`

#### app-framework

Plugin manager, capabilities and surfaces.

`app-framework`

#### app-toolkit

Conventions that plugins share, on top of the framework, client and UI.

`app-solid`, `app-toolkit`, `cli-util`

#### edge-host

Hosting of functions and plugins on EDGE and Cloudflare.

`edge-compute`, `functions-runtime-cloudflare`, `functions-simulator-cloudflare`, `plugin-builder`, `plugin-host-cloudflare`

### Developer panels

#### devtools

Developer panels for the client, ECHO and mesh.

`devtools`, `devtools-extension`

### Plugins

#### plugin-core

Plugins every Composer build needs, and the base other plugins extend.

`plugin-attention`, `plugin-client`, `plugin-deck`, `plugin-graph`, `plugin-observability`, `plugin-ontology`, `plugin-preview`, `plugin-progress`, `plugin-registry`, `plugin-search`, `plugin-settings`, `plugin-space`, `plugin-status-bar`, `plugin-testing`, `plugin-theme`

#### plugin-platform

Shared services that product plugins build on: connectors, routines, documents, files, tasks.

`plugin-connector`, `plugin-crx`, `plugin-file`, `plugin-file-system`, `plugin-markdown`, `plugin-review`, `plugin-routine`, `plugin-tasks`, `plugin-transcription`

#### plugin-assistant

The assistant and the skills that extend it.

`plugin-assistant`, `plugin-budget`, `plugin-doctor`, `plugin-sidekick`, `plugin-ste`, `plugin-viewport`

#### plugin-comms

Mail, threads, calls and meetings.

`plugin-calls`, `plugin-inbox`, `plugin-meeting`, `plugin-meeting-recorder`, `plugin-messenger`, `plugin-thread`

#### plugin-data

Structured views of data: tables, boards, sheets, maps, graphs.

`plugin-board`, `plugin-conductor`, `plugin-explorer`, `plugin-kanban`, `plugin-map`, `plugin-map-solid`, `plugin-pipeline`, `plugin-sheet`, `plugin-stack`, `plugin-table`

#### plugin-drawing

Canvas and diagram editors.

`plugin-animator`, `plugin-canvas`, `plugin-code-graph`, `plugin-excalidraw`, `plugin-illustrator`, `plugin-mermaid`, `plugin-tldraw`, `plugin-uml`

#### plugin-work

Projects, agents, CRM and code: features that combine the assistant with comms.

`plugin-agent`, `plugin-brain`, `plugin-code`, `plugin-crm`, `plugin-projects`, `plugin-sandbox`

#### plugin-media

Publishing, presentations, images and video.

`plugin-blogger`, `plugin-presenter`, `plugin-recorder`, `plugin-studio`, `plugin-video`

#### plugin-apps

Self-contained end-user apps and games.

`plugin-bookmarks`, `plugin-chess`, `plugin-commerce`, `plugin-finance`, `plugin-game`, `plugin-handpan`, `plugin-library`, `plugin-lingo`, `plugin-magazine`, `plugin-sequencer`, `plugin-terra`, `plugin-trip`, `plugin-voxel`, `plugin-zen`

#### plugin-integrations

Adapters to external services and devices. Leaves: only `plugin-shell` and `plugin-dev` may depend on them.

`plugin-apify`, `plugin-apis-guru`, `plugin-atproto`, `plugin-bitcoin`, `plugin-bluesky`, `plugin-chess-com`, `plugin-claude`, `plugin-cloudflare`, `plugin-cloudflare-ai`, `plugin-cloudflare-os`, `plugin-deepseek`, `plugin-discord`, `plugin-duffel`, `plugin-edgar`, `plugin-ethereum`, `plugin-freeq`, `plugin-github`, `plugin-google`, `plugin-heygen`, `plugin-higgsfield`, `plugin-ibkr`, `plugin-ideogram`, `plugin-iroh-beacon`, `plugin-jmap`, `plugin-lametric`, `plugin-lighthouse`, `plugin-linear`, `plugin-modelcontextprotocol`, `plugin-osrm`, `plugin-payments`, `plugin-s3`, `plugin-slack`, `plugin-stream-deck`, `plugin-trello`, `plugin-typefully`, `plugin-typesafe`, `plugin-wnfs`, `plugin-yahoo`

#### plugin-shell

Application chrome, native hosts and onboarding. Composes other plugins.

`plugin-mobile`, `plugin-native`, `plugin-navtree`, `plugin-onboarding`, `plugin-pwa`, `plugin-spotlight`, `plugin-support`

#### plugin-dev

Plugins for DXOS developers, samples and templates.

`autocue`, `plugin-autocue`, `plugin-compute-samples`, `plugin-debug`, `plugin-dev-shell`, `plugin-devtools`, `plugin-inspector`, `plugin-qa`, `plugin-sample`, `plugin-script`, `plugin-template`, `plugin-transformer`

### Consumers

#### tools

Internal developer tools and editor extensions.

`code-index`, `code-index-native`, `mdl-language-server`, `session-board`, `tree-sitter-mdl`, `vscode-impl-fold`, `vscode-mdl`

#### testing

Storybooks, end-to-end suites, evals and benchmarks.

`assistant-e2e`, `assistant-evals`, `blade-runner`, `client-e2e`, `composer-e2e`, `echo-client-e2e`, `echo-generator`, `env-tests`, `functions-testing`, `halo-e2e`, `proto-guard`, `rpc-tunnel-e2e`, `stories-agent`, `stories-assistant`, `stories-brain`, `stories-compute`, `stories-echo`, `stories-finance`, `stories-inbox`, `stories-lens`, `stories-meeting`, `stories-projects`, `stories-services`, `stories-support`, `storybook-addon-logger`, `storybook-lit`, `storybook-react`, `storybook-solid`, `storybook-testing`, `storybook-utils`, `teleport-e2e`

#### apps

Shipped applications, CLIs, bots and examples.

`cli`, `composer-app`, `composer-crx`, `composer-stream-deck`, `discord-bot`, `drawing`, `drawing-app`, `echo-sqlite-demo`, `examples`, `ner`, `tasks`, `testbench-app`, `todomvc`

#### docs

The documentation site.

`docs`

## Production dependencies that break the rules

27 edges, from `dependencies`, `peerDependencies` and `optionalDependencies`. The notes come from a search of import statements, so confirm them before removing a dependency.

| Package | Depends on | Slices | Note |
| --- | --- | --- | --- |
| `schema` | `echo-client` | `model` → `echo-engine` | Used only in tests. Move to `devDependencies`. |
| `types` | `echo-client` | `model` → `echo-engine` | Used only in tests. Move to `devDependencies`. |
| `versioning` | `echo-client` | `model` → `echo-engine` | `checkoutVersion` belongs behind the `echo` API. |
| `compute-hyperformula` | `client` | `compute` → `client` | Uses the client `Space` type. Take an ECHO database instead, or move the package up. |
| `agent-code-mode` | `client-protocol` | `assistant` → `client` | Uses client protocol types in `WorkerSandbox.ts`. |
| `assistant-toolkit` | `app-toolkit` | `assistant` → `app-toolkit` | Uses `ContainerModel` in the skill manager. Move it down, or move the skill up. |
| `assistant-toolkit` | `client-protocol` | `assistant` → `client` | Used only in tests. Move to `devDependencies`. |
| `assistant-toolkit` | `react-ui` | `assistant` → `ui-primitives` | Used only by test plugins. Move to `devDependencies`. |
| `assistant-toolkit` | `ui-theme` | `assistant` → `ui-theme` | No import found. Probably removable. |
| `pipeline-transcription` | `assistant` | `pipelines` → `assistant` | Uses only `insertReferences`. Move that helper down to `compute`. |
| `react-ui-document` | `echo-doc` | `ui-data` → `echo-engine` | Uses `Doc` from `echo-doc`. See the first open decision. |
| `react-ui-form` | `echo-doc` | `ui-data` → `echo-engine` | Uses `Doc` from `echo-doc`. See the first open decision. |
| `ui-editor` | `client` | `ui-data` → `client` | No import found. Probably removable. |
| `ui-editor` | `echo-client` | `ui-data` → `echo-engine` | Cursor helpers. See the first open decision. |
| `ui-editor` | `echo-doc` | `ui-data` → `echo-engine` | `Doc` accessor. See the first open decision. |
| `ui-editor` | `nlp` | `ui-data` → `pipelines` | Uses the `Document` and `Upos` types and `sourceHash`. Move the decoration to its consumer. |
| `react-ui-canvas-compute` | `app-framework` | `ui-domain` → `app-framework` | Really the conductor UI. Move it into `plugin-conductor` or split out the conductor shapes. |
| `react-ui-canvas-compute` | `app-toolkit` | `ui-domain` → `app-toolkit` | Really the conductor UI. Move it into `plugin-conductor` or split out the conductor shapes. |
| `react-ui-canvas-compute` | `conductor` | `ui-domain` → `assistant` | Really the conductor UI. Move it into `plugin-conductor` or split out the conductor shapes. |
| `react-ui-canvas-compute` | `react-client` | `ui-domain` → `client-ui` | Really the conductor UI. Move it into `plugin-conductor` or split out the conductor shapes. |
| `react-ui-trace` | `react-client` | `ui-domain` → `client-ui` | Uses the client `Space`. Take an ECHO database instead. |
| `plugin-assistant` | `devtools` | `plugin-assistant` → `devtools` | Uses `InvocationTraceContainer`. Move it to `react-ui-trace`. |
| `plugin-calls` | `devtools` | `plugin-comms` → `devtools` | Uses `JsonView` and `StatCard`. Move them to `ui-components`. |
| `plugin-canvas` | `plugin-meeting` | `plugin-drawing` → `plugin-comms` | Uses meeting capabilities. Invert through a capability. |
| `plugin-canvas` | `plugin-sheet` | `plugin-drawing` → `plugin-data` | Mostly sample content. Move the samples to a story or `testing`. |
| `plugin-agent` | `plugin-explorer` | `plugin-work` → `plugin-data` | Uses `ForceGraph`. Move it to `react-ui-graph`. |
| `plugin-code` | `plugin-github` | `plugin-work` → `plugin-integrations` | Uses GitHub capabilities directly. Invert it through a capability, or treat GitHub as platform. |

## Dev dependencies that break the rules

64 edges, used by tests and stories. They matter because moon's `tagRelationships` checks dev dependencies the same way as production ones.

| Slices | Edges |
| --- | --- |
| `build` → `plugin-apps` | `eslint-plugin-rules` → `plugin-chess` |
| `echo` → `echo-engine` | `echo-react` → `echo-client`, `echo-solid` → `echo-client` |
| `echo-engine` → `model` | `echo-sqlite` → `types` |
| `echo-engine` → `compute` | `echo-sqlite` → `compute` |
| `model` → `echo-engine` | `link` → `echo-client`, `pipeline` → `echo-client` |
| `model` → `client` | `types` → `client-protocol` |
| `assistant` → `client` | `agent-runtime` → `client-protocol`, `assistant-toolkit` → `client-protocol` |
| `assistant` → `ui-theme` | `assistant-toolkit` → `ui-theme` |
| `assistant` → `ui-components` | `assistant-toolkit` → `react-ui-syntax-highlighter` |
| `assistant` → `app-framework` | `assistant-toolkit` → `app-framework` |
| `assistant` → `edge-host` | `conductor` → `edge-compute` |
| `assistant` → `plugin-platform` | `assistant-toolkit` → `plugin-markdown` |
| `pipelines` → `echo-engine` | `crawler` → `echo-client`, `extractor-lib` → `echo-client`, `extractor` → `echo-client`, `pipeline-discord` → `echo-client`, `pipeline-email` → `echo-client`, `pipeline-support` → `echo-client`, `pipeline-transcription` → `echo-client` |
| `client` → `ui-theme` | `worker-framework` → `ui-theme` |
| `client` → `ui-primitives` | `worker-framework` → `react-ui` |
| `ui-theme` → `ui-primitives` | `brand` → `react-ui`, `ui-icons` → `react-ui` |
| `app-graph` → `ui-primitives` | `app-graph` → `react-ui` |
| `app-graph` → `client-ui` | `app-graph` → `react-client` |
| `ui-components` → `ui-data` | `react-ui-components` → `react-ui-markdown`, `react-ui-diagram` → `react-ui-editor`, `react-ui-diagram` → `ui-editor` |
| `ui-data` → `echo-engine` | `react-ui-document` → `echo-client`, `react-ui-editor` → `echo-client`, `react-ui-editor` → `echo-doc`, `ui-template` → `echo-client` |
| `ui-data` → `compute` | `react-ui-editor` → `ai` |
| `ui-data` → `client-ui` | `react-ui-document` → `react-client`, `react-ui-editor` → `react-client`, `react-ui-form` → `react-client`, `react-ui-mosaic` → `react-client`, `react-ui-query` → `react-client`, `react-ui-table` → `react-client` |
| `reflect` → `echo` | `introspect` → `echo`, `introspect` → `echo-react` |
| `ui-domain` → `echo-engine` | `react-ui-trace` → `echo-client` |
| `ui-domain` → `assistant` | `react-ui-canvas-compute` → `assistant`, `react-ui-canvas-compute` → `assistant-toolkit` |
| `client-ui` → `model` | `react-client` → `schema` |
| `app-framework` → `ui-components` | `app-framework` → `react-ui-list` |
| `app-toolkit` → `echo-engine` | `app-toolkit` → `echo-client` |
| `plugin-platform` → `plugin-integrations` | `plugin-tasks` → `plugin-github` |
| `plugin-assistant` → `plugin-data` | `plugin-assistant` → `plugin-map`, `plugin-assistant` → `plugin-table` |
| `plugin-assistant` → `plugin-apps` | `plugin-assistant` → `plugin-chess` |
| `plugin-comms` → `plugin-assistant` | `plugin-meeting` → `plugin-assistant` |
| `plugin-data` → `plugin-comms` | `plugin-pipeline` → `plugin-inbox` |
| `plugin-data` → `plugin-drawing` | `plugin-stack` → `plugin-illustrator`, `plugin-stack` → `plugin-tldraw` |
| `plugin-drawing` → `plugin-integrations` | `plugin-code-graph` → `plugin-typesafe` |
| `plugin-drawing` → `testing` | `plugin-canvas` → `storybook-testing` |
| `plugin-work` → `plugin-integrations` | `plugin-projects` → `plugin-github` |
| `plugin-media` → `plugin-assistant` | `plugin-presenter` → `plugin-assistant` |
| `plugin-media` → `plugin-drawing` | `plugin-presenter` → `plugin-illustrator` |
| `plugin-dev` → `testing` | `plugin-debug` → `storybook-testing` |

## Open decisions

1. **Should `ui-data` see `echo-doc`?** The editors bind to CRDT documents, which live in `echo-engine`. The proposal is to expose the `Doc` accessor and cursor helpers from the `echo` slice, not to open the engine to UI.
2. **How should tests get a database?** Most dev violations on `echo-engine` are uses of `@dxos/echo-client/testing`. A test-only package in a slice above the engine would not help lower slices, so the realistic choices are to exempt dev dependencies or to allow the edge.
3. **Is `plugin-integrations` one slice?** It is the largest plugin slice. Splitting it by domain would be tighter, but would leave many small slices.

## Enforcement

In moon this becomes one `slice-<name>` tag per project and one `constraints.tagRelationships` entry per slice. Tested on moon 2.6.9:

- A dependency needs any one of the listed tags. A slice's own tag is always allowed.
- A dependency with no slice tag fails, so every project must be tagged before the rules are switched on.
- Dev, build and peer dependencies are checked like production ones. The config schema has no option to exempt a scope or a single edge.
- A violation fails project graph generation, not a lint task. `moon query projects` exits with an error, and any command that needs the graph should fail the same way.

Because of the last two points, moon can enforce this only after both violation tables are empty. Until then, a script that reads the package manifests and carries a baseline of known violations is the practical way to stop new ones.

## Not covered

These are not moon projects: `vscode-extension`, `discord-worker`, `beast`, `vite-plugin-log-example`, the `composer-forensics` scripts, `templates/typescript`, and package fixtures under `__fixtures__`.
