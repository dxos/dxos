# Slices

A slice is a named group of packages with a fixed list of slices it may depend on. Every package belongs to exactly one slice. The slices, their members and the allowed relationships are in [`.config/slices.yml`](../../../.config/slices.yml).

The central rule: product code depends on `core-api`, never on an implementation. Implementations are grouped by the runtime they serve, and `plugin-host` binds the two.

This is a target. 177 production dependencies break it today: 136 are plugins that use an implementation directly, and 41 are other edges. They are recorded in a baseline, so the checks pass and reject new ones.

## Rules

1. A package may depend on its own slice and on the slices listed for it. The lists are not transitive.
2. Every slice may use `vendor` and `common`, and every slice after `tooling` may use `tooling`.
3. `plugin-core`, `plugin-features` and `plugin-integrations` never depend on a `runtime-*` slice. They reach an implementation only through a service or capability that `plugin-host` provides.
4. `core-api` depends on nothing but `vendor`, `common` and `tooling`.
5. A new package joins the lowest slice that allows its dependencies.

## Enforcement

Two checks, both in the Check workflow. Together they cover every import: code cannot import what is not declared, and a package cannot declare what its slice does not allow.

| Check | Question | Runs in |
| --- | --- | --- |
| `pnpm check-slices` | May this package declare this dependency? | `check-compile` job |
| `declared-dependencies` lint rule | Is this import declared? | `moon run :lint`, and the editor |

**Slices.** Production dependencies follow the strict rules. Dev dependencies may also use the slices in `devDependsOn`, because tests and stories run against a real implementation. They still may not reach up into `plugin-features`, `plugin-integrations`, `plugin-shell` or `apps`.

**Imports.** Shipped source, meaning `src` without tests, stories and testing helpers, may import only production dependencies. Everything else may also import the package's `devDependencies` and whatever the root `package.json` declares, since shared test tooling lives there. Packages that nothing installs, such as apps and stories, are exempt from the split. The exemptions are in `.oxlintrc.json`.

**Baseline.** `.config/dependency-baseline.json` lists the violations that predate the checks. An entry that is fixed has to be removed with `pnpm check-slices --update`, so the list can only shrink. Some `imports` entries may be deliberate, where a build bundles a dev dependency into its output. Check that before moving one to `dependencies`.

Moon's `constraints.tagRelationships` was not used. Tested on moon 2.6.9, it checks dev dependencies like production ones, and a violation fails project graph generation.

## Core API

`echo`, `echo-memory`, `halo` and `compute` are the APIs. The other members are there because the APIs depend on them, directly or through each other, or are thin additions to them (`echo-query`, `operation`, `versioning`). `ai` is the weakest fit: `compute` depends on it, but it also holds model resolvers, which are implementation.

React bindings to the APIs (`echo-react`, `halo-react`) are in `ui`, so `core-api` stays free of UI frameworks.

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
| `react-client` | 25 | `useClient`, `Space`, `getSpace` | Hooks over `echo` and `halo` in `ui` |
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
| `react-ui-canvas-compute` | `app-framework`, `app-toolkit`, `react-client` | `ui` → `runtime-tab`, `app-framework` | Conductor UI. Move into `plugin-conductor`. |
| `react-ui-document` | `echo-doc` | `ui` → `runtime-shared` | Needs `Doc` in `echo`. |
| `react-ui-form` | `echo-doc` | `ui` → `runtime-shared` | Needs `Doc` in `echo`. |
| `react-ui-trace` | `react-client`, `compute-runtime` | `ui` → `runtime-shared`, `runtime-tab` | Take an ECHO database and the trace types from `compute`. |
| `ui-editor` | `client`, `echo-client`, `echo-doc` | `ui` → `runtime-shared`, `runtime-tab` | `client` has no import. The rest needs `Doc` and text cursors in `echo`. |
| `app-framework` | `compute-runtime`, `edge-client` | `app-framework` → `runtime-shared` | Take the process manager and EDGE client as services. |
| `app-toolkit` | `client`, `migrations`, `react-client`, `client-protocol`, `config`, `credentials`, `edge-client` | `app-framework` → `runtime-shared`, `runtime-tab` | The widest leak: plugins that use it get the client transitively. Replace with `echo` and `halo`. |
| `cli-util` | `client`, `edge-client` | `app-framework` → `runtime-shared`, `runtime-tab` | Connects to a client. Split the runtime part into `runtime-cli`. |
| `edge-compute` | `client` | `runtime-workerd` → `runtime-tab` | Mixes deploy code and worker code. Split it. |
| `plugin-assistant` | `devtools` | `plugin-features` → `plugin-shell` | Move `InvocationTraceContainer` to `ui`. |
| `plugin-calls` | `devtools` | `plugin-features` → `plugin-shell` | Move `JsonView` and `StatCard` to `ui`. |
| `plugin-code` | `plugin-github` | `plugin-features` → `plugin-integrations` | Invert through a capability. |

The notes come from a search of import statements, so confirm them before removing a dependency.

## Not covered

- Package fixtures, which are test data, and the example and package templates.
- `chess-mcp-demo`, a reference copy under `.agents/projects`.
- The root `@dxos/dxos` manifest.
- `code-index-native`, `moon-dependency-closure` and `tree-sitter-mdl`, which have no `package.json`.
