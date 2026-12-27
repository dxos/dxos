# How t3code integrates Claude Code

Reference notes on the Claude Code integration in [t3code](https://github.com/pingdotgg/t3code)
(the open-source coding-agent GUI by Ping), for the team building Composer's `plugin-claude`.

- **Commit read:** [`0353e276be35d8ab1a84d0d009db8c5bb7388cdd`](https://github.com/pingdotgg/t3code/tree/0353e276be35d8ab1a84d0d009db8c5bb7388cdd) (2026-12-02).
- **SDK version:** `@anthropic-ai/claude-agent-sdk` `^0.3.321` (`apps/server/package.json`).
- All links below are pinned to that commit. Line numbers in the prose refer to the same files.

Abbreviations used in links:

- `Adapter` = [`apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts) (16.5k lines; the per-thread runtime)
- `Provider` = [`apps/server/src/provider/ClaudeProvider.ts`](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts) (health, auth and capability probe)
- `Driver` = [`apps/server/src/provider/Drivers/ClaudeDriver.ts`](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts) (wires one Claude "instance")

## Summary

t3code drives Claude Code through the **TypeScript Claude Agent SDK** (`query()` from
`@anthropic-ai/claude-agent-sdk`) in **streaming-input mode**: one long-lived CLI process per
thread, fed `SDKUserMessage`s from a queue, with `includePartialMessages: true` for token-level
streaming. It does **not** use ACP, a PTY or the raw `--output-format stream-json` protocol for
the main chat. (It does use `claude -p --output-format json --json-schema` for one-shot text
generation, and it also supports `claude-agent-acp` as a separate, generic "ACP Registry" agent.)

Key design choices:

1. **Auth is entirely Claude Code's own.** t3code never logs in, never stores an Anthropic
   token, and never sets `CLAUDE_CODE_OAUTH_TOKEN` itself. It detects auth state by running the
   SDK's `initialize` handshake with a prompt that never yields (no API request is made) and
   reading `account` from the init result. Signed-out users are told to run `claude auth login`,
   which the onboarding UI runs in an embedded terminal. Multiple accounts = multiple
   "instances", each with its own `CLAUDE_CONFIG_DIR` (never `HOME`, which would hide the macOS
   Keychain login). API keys, gateways and OpenRouter go in per-instance environment variables,
   marked sensitive and stored in t3code's secret store.
2. **Usage limits come from the CLI, not from HTTP.** The probe calls the SDK's
   `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET()` control request (the CLI's
   `get_usage`) and live turns consume `rate_limit_event` messages, so 5-hour / weekly /
   model-scoped / monthly-spend windows work for Keychain logins too. Only the optional
   "reset credits" feature reads the OAuth access token from `.credentials.json` and calls
   `api.anthropic.com/api/oauth/usage` directly — and that is skipped on macOS (Keychain) and for
   `CLAUDE_CODE_OAUTH_TOKEN` users, and gated behind an explicit "usage access" consent.
3. **Permissions are a full `canUseTool` implementation**, installed in every mode, mapping
   t3code's four modes (Supervised / Auto-accept edits / Auto / Full access, plus Plan) to Claude
   permission modes, with `AskUserQuestion` and `ExitPlanMode` intercepted as UI artifacts and
   "always allow" translated into session-scoped `PermissionUpdate`s.
4. **Checkpoints and diffs are t3code's own git snapshots** (temp index → `commit-tree` →
   `refs/t3/orchestration-v2/checkpoints/...`), not Claude's file checkpointing. Conversation
   rewind uses the SDK's `resumeSessionAt`; fork uses the SDK's `forkSession()`.
5. A very large amount of code handles process hygiene and recovery: process groups, stale CLI
   binary after an update, MCP registration timeouts, missing transcripts, root refusal of
   bypass mode, steering, background tasks and idle compaction.

## Feature table

| Feature | Supported? | Mechanism | Source |
| --- | --- | --- | --- |
| Transport to Claude Code | Yes | Agent SDK `query()` in streaming-input mode; custom `spawnClaudeCodeProcess` | [Adapter#L1778-L1925](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1778-L1925) |
| ACP (`claude-agent-acp`) | Secondary | Generic ACP Registry provider, Claude-specific subagent decoding only | [claudeAcp.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/packages/provider-acp-registry/src/server/claudeAcp.ts) |
| Install / version check | Yes | `claude --version`; npm latest-version advisory; "Update now" | [Provider#L704-L779](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L704-L779) |
| Subscription login | Delegated | User runs `claude auth login` (embedded terminal); no in-app OAuth | [providerReadiness.logic.ts#L67-L78](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/web/src/onboarding/providerReadiness.logic.ts#L67-L78) |
| Auth detection | Yes | SDK `initializationResult().account` from a never-yielding prompt | [Provider#L479-L610](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L479-L610) |
| API key / gateway / Bedrock | Yes | Per-instance env vars (sensitive → secret store); `ANTHROPIC_BASE_URL` detection | [Provider#L829-L870](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L829-L870) |
| `CLAUDE_CODE_OAUTH_TOKEN` (setup-token) | Passive | Works if the user sets it as an env var; disables reset credits and org-ID lookup | [Driver#L352-L357](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L352-L357) |
| Expired login mid-turn | Yes | `assistant.error === "authentication_failed"` → curated "run `claude auth login`" failure | [Adapter#L12274-L12279](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12274-L12279) |
| Multiple accounts | Yes | Multiple instances, each a distinct `CLAUDE_CONFIG_DIR` | [ClaudeHome.ts#L16-L47](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L16-L47) |
| New session | Yes | t3code allocates the UUID and passes `sessionId` | [Adapter#L2681-L2683](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2681-L2683) |
| Resume | Yes | `resume` + history pre-read + `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` | [Adapter#L1786-L1824](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1786-L1824) |
| Fork | Yes | SDK `forkSession(sessionId, { upToMessageId })` | [Adapter#L2320-L2360](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2320-L2360) |
| Rewind conversation | Yes | Store `resumeSessionAt`; next open resumes at that message | [Adapter#L16289-L16367](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L16289-L16367) |
| Interrupt / stop | Yes | `query.interrupt()` (10 s timeout) then `close()` | [Adapter#L15350-L15375](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L15350-L15375) |
| Steering (message mid-turn) | Yes | Offer an `SDKUserMessage` with `priority: "next"` into the live queue | [Adapter#L15515-L15545](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L15515-L15545) |
| Text / thinking streaming | Yes | `stream_event` `content_block_*` deltas; `thinking: {type:"adaptive", display:"summarized"}` | [Adapter#L12059-L12140](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12059-L12140) |
| Tool calls, subagents, todos | Yes | Assistant `tool_use` blocks, `task_started`/`task_notification`, `TodoWrite` | [Adapter#L12937](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12937) |
| Permission prompts | Yes | `canUseTool` → UI request → `PermissionResult` | [Adapter#L13653-L13920](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13653-L13920) |
| Plan / acceptEdits / auto / bypass | Yes | Mode mapping + live `setPermissionMode` | [Adapter#L3916-L4030](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3916-L4030) |
| `AskUserQuestion` | Yes | Intercepted in `canUseTool`; answers returned via `updatedInput.answers` | [Adapter#L13709-L13777](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13709-L13777) |
| Model selection | Yes | Bundled + remote catalog, init `models`, custom models; live `setModel` | [claudeModelOptions.ts#L32-L81](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/claudeModelOptions.ts#L32-L81) |
| Effort / thinking / fast mode | Yes | `effort` option; flag settings (`alwaysThinkingEnabled`, `fastMode`, `ultracode`) via `applyFlagSettings` | [Adapter#L14276-L14300](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14276-L14300) |
| MCP servers | Yes | t3code's own HTTP MCP + user servers via `setMcpServers()` after init | [Adapter#L2940-L3030](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2940-L3030) |
| MCP OAuth | Yes | `mcp_authenticate` / `mcp_oauth_callback_url` control requests, paste-back URL | [Adapter#L2212-L2240](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2212-L2240) |
| MCP elicitation | Yes | SDK `onElicitation` callback → UI | [Adapter#L13922-L14083](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13922-L14083) |
| Git worktrees | Yes | Per-thread "local" or "worktree" mode, created by t3code's GitManager | [GitManager.ts#L1101](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/git/GitManager.ts#L1101) |
| Diffs / checkpoints / undo | Yes (own) | Git snapshots under `refs/t3/orchestration-v2/checkpoints` | [CheckpointService.ts#L37](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/CheckpointService.ts#L37) |
| Claude's own file checkpointing | **No** | `enableFileCheckpointing` / `rewindFiles` unused | — |
| Subscription limits | Yes | `get_usage` control request + `rate_limit_event` stream | [claudeUsageLimits.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeUsageLimits.ts) |
| Reset credits ("Use reset") | Yes, not macOS | Direct `api.anthropic.com/api/oauth/usage?cedar_ember=1` + `reset_rate_limits` | [claudeResetCredits.ts#L194-L290](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeResetCredits.ts#L194-L290) |
| Token / cost history | Yes | Scans `<CLAUDE_CONFIG_DIR>/projects/**/*.jsonl`, prices at API rates | [claudeUsage.ts#L135-L149](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/claudeUsage.ts#L135-L149) |
| Context window meter | Yes | `result.modelUsage[*].contextWindow` and per-model ledgers | [ClaudeTurnTokenUsage.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeTurnTokenUsage.ts) |
| Images / PDFs | Yes | Base64 `image` / `document` content blocks with a byte and page budget | [Adapter#L3647-L3830](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3647-L3830) |
| Slash commands | Yes | From init `commands`, per workspace; `/compact` always added | [Provider#L632-L663](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L632-L663) |
| Skills & plugins | Yes | Own filesystem discovery + `/name` dispatch shaping; `skillOverrides` to disable | [ClaudeSkills.ts#L860](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeSkills.ts#L860) |
| Hooks | Partial | User hooks run as normal; t3code adds SDK `SubagentStart` and `Stop` hook callbacks | [Adapter#L2807-L2816](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2807-L2816) |
| Compaction | Yes | `/compact`, `autoCompactWindow`, idle compaction before cache expiry | [Adapter#L12335-L12360](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12335-L12360) |
| Prompt suggestions | Yes (labs) | `promptSuggestions: true`, `prompt_suggestion` messages | [Adapter#L11746-L11768](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L11746-L11768) |
| API retries | Yes | `system/api_retry` → retry banner with attempt counts | [Adapter#L12481-L12500](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12481-L12500) |
| Text generation (titles, commits) | Yes | `claude -p --output-format json --json-schema … --tools ""` | [ClaudeTextGeneration.ts#L328-L365](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/textGeneration/ClaudeTextGeneration.ts#L328-L365) |
| Import existing CLI sessions | Yes | Scans Claude's transcripts on the welcome page | [AgentSessionScanner.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/project/AgentSessionScanner.ts) |
| Claude in Chrome | Yes | User adds `--chrome` to launch arguments | [providers-claude.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/providers-claude.md) |
| In-app subscription login (OAuth/PKCE) | **No** | — | — |
| Cost from `total_cost_usd` | **No** | Costs are recomputed from token counts at API-equivalent rates | [usage.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/usage.md) |

## 1. Transport: how t3code talks to Claude Code

**Agent SDK, streaming input, one process per thread.** The runner creates an unbounded queue of
`SDKUserMessage`s and passes it as the `prompt` async iterable of `query()`
([Adapter#L1778](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1778),
[Adapter#L1916-L1925](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1916-L1925)).
Each turn and each steer is an `offer` into that queue; the CLI stays alive between turns, so the
prompt cache and background tasks survive. The runner wraps every `Query` control method it uses:
`setModel`, `applyFlagSettings`, `setPermissionMode`, `interrupt`, `setMcpServers`,
`mcpServerStatus`, `readMcpResource`, `reconnectMcpServer`, plus raw control requests for
`rename_session`, `list_permission_rules`, `mcp_authenticate`, `mcp_oauth_callback_url` and
task stop/list (interface at
[Adapter#L800-L1000](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L800-L1000),
implementations at
[Adapter#L2107-L2290](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2107-L2290)).

**Query options** are built in one function, `makeClaudeQueryOptions`
([Adapter#L2615-L2830](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2615-L2830)):

- `systemPrompt: { type: "preset", preset: "claude_code", append: … }` — keeps Claude Code's
  prompt and appends t3code runtime/orchestration instructions. User `--append-system-prompt(-file)`
  launch args are folded into `append` because the SDK's value overwrites the CLI flag.
- `includePartialMessages: true`, `title` (skips Claude's own naming request), `tools` preset,
  `additionalDirectories` (cwd, extra roots, the attachments dir, `--add-dir`s), `plugins` from
  `--plugin-dir`, and every other user launch arg passed through `extraArgs`.
- User "launch arguments" are parsed and mapped onto SDK options (`--permission-mode`,
  `--dangerously-skip-permissions`, `--settings`, `--add-dir`, …) rather than passed raw.

**Process spawning is custom.** `spawnClaudeCodeProcess` is replaced so the CLI runs in its own
process group, launched through a shell that `cd`s itself (a hung network mount cannot freeze the
server), with stderr captured only until the first message, descendant tracking for background
jobs, and a Windows variant that spawns from a worker thread
([Adapter#L444](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L444),
[Adapter#L1858-L1915](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1858-L1915)).
On Windows they resolve `.cmd` shims to the real `claude.exe`/`cli.js` because the SDK cannot spawn
launcher scripts
([ClaudeExecutable.ts#L43-L75](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeExecutable.ts#L43-L75)).

**Environment hygiene.** Every Claude process gets `CLAUDE_CODE_ENTRYPOINT=t3-code`, and the
variables a parent Claude Code session exports (`CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`,
`CLAUDE_CODE_MESSAGING_SOCKET`, `CLAUDE_EFFORT`, …) plus `ELECTRON_RUN_AS_NODE` are stripped, so a
t3code launched from inside Claude Code does not spawn children that think they are part of that
session
([ClaudeHome.ts#L49-L91](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L49-L91)).

**SDK functions that read `process.env.CLAUDE_CONFIG_DIR`** (`forkSession`, `getSessionMessages`)
run in a child "history worker" process for non-default homes, so concurrent instances do not
fight over the server's environment
([Adapter#L1597-L1653](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1597-L1653),
[claude-history-worker.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/claude-history-worker.ts)).

**ACP path (secondary).** t3code also has a generic ACP Registry provider that can run
`@agentclientprotocol/claude-agent-acp`. It negotiates ACP v2 preview and falls back to v1; the
only Claude-specific code decodes `Agent`/`Task` tool calls and `_meta` `subagent_update` /
`session_message` notifications into subagent nodes
([claudeAcp.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/packages/provider-acp-registry/src/server/claudeAcp.ts),
[adapter.ts#L228](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/packages/provider-acp-registry/src/server/adapter.ts#L228),
[providers-acp.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/providers-acp.md)).
Their docs list what that path loses: ACP agents "cannot rewind their own conversation", so a
checkpoint rollback starts a fresh session seeded with kept history, and permissions are answered
by t3code mode rather than native modes. The first-class Claude provider is the SDK one.

## 2. Installation, version and health probe

`checkClaudeProviderStatus`
([Provider#L665-L915](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L665-L915)) runs:

1. `claude --version` (20 s timeout). Missing binary → "not found on PATH"; non-zero exit → error.
2. A version-based model gate: models newer than the installed CLI are listed as "update required".
3. The capability probe (below), cached per binary + config dir for 5 minutes, and only when
   usage was returned
   ([Driver#L233-L295](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L233-L295)).

The **capability probe** is the core trick
([Provider#L478-L610](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L478-L610)):
`query()` is called with a prompt generator that awaits an abort signal and never yields, so only
local initialize IPC happens and no Anthropic request is sent. Options disable hooks
(`settings: { disableAllHooks: true }` so `SessionStart` hooks do not fire on every refresh),
`allowedTools: []`, `mcpServers: {}` with `--strict-mcp-config` (omitted when a managed
`managed-mcp.json` forbids it), `ENABLE_CLAUDEAI_MCP_SERVERS=false`, `persistSession: false`
([Provider#L259-L296](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L259-L296)).
From `initializationResult()` it reads `account` (email, subscriptionType, tokenSource,
apiKeySource, apiProvider), `commands` and `models`; in parallel it calls the experimental usage
request (`skipBehaviors: true` to avoid scanning GBs of transcripts) and the undocumented
`getSettings()` (for `maxEffortLevel` caps).

The CLI is also watched for being **replaced by an update** while a thread's process is alive
(`claudeProgramWasReplaced` compares realpaths); the next turn reopens on the new binary
([ClaudeExecutable.ts#L77-L105](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeExecutable.ts#L77-L105),
[Adapter#L14437-L14445](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14437-L14445)).

## 3. Authentication

**t3code never authenticates on Claude Code's behalf.** It uses whatever login the CLI already has
in its config dir (Keychain on macOS, `.credentials.json` elsewhere).

- **Detection.** `claudeAuthStatus`: probe success alone does not prove auth; only
  `tokenSource: "none"` with no API key, email or subscription means signed out. Non-first-party
  `apiProvider` (Bedrock, Vertex) counts as authenticated
  ([Provider#L210-L225](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L210-L225)).
  If `ANTHROPIC_BASE_URL` (from env or Claude's `settings.json` `env`) points elsewhere, the
  account fields are ignored and the auth label becomes "Custom API endpoint"
  ([Provider#L829-L870](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L829-L870)).
- **Labelling.** `subscriptionType` is mapped to Pro / Max / Ultra / Team / Enterprise / Free, and
  API keys to "Claude API Key"
  ([Provider#L111-L208](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L111-L208)).
- **Signed out.** The provider goes to `error` with "Run `claude auth login`"; with a custom config
  dir the message names the exact `CLAUDE_CONFIG_DIR` and cwd to run it from
  ([ClaudeHome.ts#L176-L186](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L176-L186)).
  An unauthenticated result also invalidates the probe cache so the next refresh re-checks
  ([Driver#L322-L326](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L322-L326)).
- **Login UX.** Onboarding's "Sign in" opens an in-app terminal running
  `<binaryPath> auth login`
  ([providerReadiness.logic.ts#L67-L78](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/web/src/onboarding/providerReadiness.logic.ts#L67-L78),
  [welcome-page.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/welcome-page.md)).
- **Expired login during a turn.** An assistant message with `error: "authentication_failed"` sets
  a curated failure message for the turn (CLI stderr is deliberately not surfaced, as it can hold
  private text). A `result` with `api_error_status: 403` shows Claude's own text, since re-login
  cannot grant access
  ([Adapter#L12274-L12279](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12274-L12279),
  [Adapter#L13276-L13310](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13276-L13310)).
- **API keys, OpenRouter, gateways.** Per-instance environment variables
  (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, …). Variables marked
  sensitive are moved into t3code's secret store (optionally 1Password)
  ([providerInstance.ts#L35-L67](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/packages/contracts/src/providerInstance.ts#L35-L67),
  [settingsSecrets.ts#L95-L105](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/settingsSecrets.ts#L95-L105)).
  If a proxy rewrites the reported Claude Code version, the turn error explains that
  `claude update` will not help
  ([Adapter#L13289-L13305](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13289-L13305)).
- **`CLAUDE_CODE_OAUTH_TOKEN`.** Not produced or managed by t3code. If the user sets it as an env
  var it simply works; the driver then treats the login as not "saved OAuth" and skips the
  organization-ID read and reset credits
  ([Driver#L352-L357](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L352-L357)).
  Their docs note `--chrome` does not work with `setup-token` logins.
- **Multiple accounts.** One instance per `CLAUDE_CONFIG_DIR`. The setting is applied as
  `CLAUDE_CONFIG_DIR`, never `HOME`, because "Changing HOME hides macOS Keychain credentials"
  ([ClaudeHome.ts#L34-L47](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L34-L47)).
  Threads can move only between instances that share a canonical config dir (the "continuation
  group key", realpath-resolved)
  ([ClaudeHome.ts#L149-L163](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L149-L163)).
  An account switch detected between probes (email or org changed) drops cached capabilities
  ([Driver#L365-L375](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L365-L375)).

## 4. Session lifecycle

- **Start.** t3code allocates the session UUID and passes `sessionId` (fresh) or `resume`
  ([Adapter#L2681-L2683](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2681-L2683)).
  If MCP registration times out on a fresh session, it retries under a new UUID, because the old
  ID may already have a transcript; the adapter adopts the ID from the `system/init` message, as it
  does after `/clear`
  ([Adapter#L2300-L2318](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2300-L2318)).
  Boot gets a 5-minute deadline; MCP registration 90 s
  ([Adapter#L398-L399](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L398-L399)).
- **Resume.** Before resuming, the worker reads the transcript with `getSessionMessages`. If the
  history does not end on a failed request, the process gets
  `CLAUDE_CODE_RESUME_INTERRUPTED_TURN=1` and `CLAUDE_CODE_RESUME_REASON=user_resume`; otherwise the
  CLI would replay the failed request and then run the new prompt as a second turn. It also picks
  the `resumeSessionAt` boundary from history
  ([Adapter#L1786-L1824](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1786-L1824),
  [Adapter#L1490](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1490)).
  A `No conversation found with session ID:` result is detected and handled as a missing
  transcript
  ([Adapter#L424-L425](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L424-L425),
  [Adapter#L2056-L2063](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2056-L2063)).
- **Reuse vs reopen.** A live process is reused for the next turn when the thread, permission
  policy and model "query identity" match. If only model/effort changed and it can be applied live,
  `setModel` + `applyFlagSettings` are sent; otherwise the process is replaced — unless it runs
  background work, which blocks replacement
  ([Adapter#L14437-L14500](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14437-L14500)).
- **Fork.** SDK `forkSession(sessionId, { upToMessageId })`, in the worker for custom homes
  ([Adapter#L2320-L2360](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2320-L2360),
  [Adapter#L16369-L16390](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L16369-L16390)).
- **Rewind.** `rollbackThread` refuses while a turn is active, computes the message UUID to keep,
  and stores it as `resumeSessionAt` in the thread's native metadata; the next open resumes there
  ([Adapter#L16289-L16367](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L16289-L16367)).
- **Interrupt.** Marks the turn interrupted, calls `query.interrupt()` with a 10 s timeout, then
  closes the query (kills the CLI) and waits for confirmation
  ([Adapter#L15350-L15375](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L15350-L15375)).
  A compaction aborted by the interrupt is not reported as failed.
- **Steering.** A message sent during a turn is offered with `priority: "next"`; a model change
  sent with it is applied live if possible
  ([Adapter#L15515-L15545](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L15515-L15545)).
- **Multiple sessions.** Many threads, each with its own process; many instances (accounts) per
  server.
- **Goals.** `/goal` is sent as a single text block; an SDK `Stop` hook returns
  `{ continue: false }` when a goal is active and a wake is pending
  ([Adapter#L14338-L14345](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14338-L14345)).

## 5. Streaming into the UI

The message loop
([Adapter#L11740-L13520](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L11740-L13520))
converts SDK messages into t3code's provider events (`node.updated`, `turn_item.updated`,
`runtime_request.updated`, …):

- **Text and thinking.** Top-level `stream_event`s: `content_block_start` (thinking or text) opens
  an item with ID `<messageId>:thinking:<n>` / `:text:<n>`, `thinking_delta` / `text_delta` append,
  `content_block_stop` completes
  ([Adapter#L12059-L12140](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12059-L12140)).
  Thinking summaries are requested with `thinking: { type: "adaptive", display: "summarized" }`,
  `showThinkingSummaries: true` in settings and `--thinking-display summarized`, unless the user
  turned thinking off
  ([Adapter#L2671-L2677](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2671-L2677),
  [Adapter#L2763-L2776](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2763-L2776)).
- **Tool calls** start from `canUseTool` (so approvals have a node to hang on) or from assistant
  `tool_use` blocks; results come from user `tool_result` blocks
  ([Adapter#L5007](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L5007)).
- **Subagents** (`Agent` tool, `system/task_started`, `task_progress`, `task_notification`)
  become child nodes, including nested ones (`spawn_depth`). Background tasks and their output
  tails are tracked
  ([ClaudeTaskOutputTail.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeTaskOutputTail.ts)).
- **Todos.** `TodoWrite` at top level becomes a task list (needs
  `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` per their docs)
  ([Adapter#L12937](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12937)).
- **Prompt echo gating.** The SDK replays user prompts; frames are held until the echo arrives,
  except that permission prompts release them
  ([Adapter#L5356-L5400](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L5356-L5400)).
- **Retries.** `system/api_retry` drives a retry banner (`attempt`, `max_retries`,
  `retry_delay_ms`)
  ([Adapter#L12481-L12500](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12481-L12500)).
- Every SDK frame in and out is logged to an NDJSON protocol log with secrets redacted
  ([EventNdjsonLogger.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/EventNdjsonLogger.ts)).

## 6. Permissions and approval modes

**Mode mapping.** `permissionModeForClaudeRuntimePolicy`
([Adapter#L3916-L3964](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3916-L3964)):
Plan → `plan`; Supervised → `default`; Auto-accept edits → `acceptEdits`; Auto → `auto`;
Full access → `bypassPermissions` (+ `allowDangerouslySkipPermissions`); read-only sandbox →
`dontAsk` with a read-only tool list. `claudeRuntimeQueryPolicyForRuntimePolicy`
([Adapter#L3985-L4030](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3985-L4030))
downgrades bypass to `auto` or `default` when Claude settings disable it.
`resolveClaudeModeAvailability` reads `disableBypassPermissionsMode` / `disableAutoMode` from
managed, remote, user and project settings with the SDK's `resolveSettings()`, so the UI greys out
modes Claude will refuse
([Adapter#L4149-L4180](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L4149-L4180),
[Driver#L529-L545](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L529-L545)).

**`canUseTool`** is installed in every mode, on purpose (they suppress the SDK's
"canUseTool shadowed" warning at
[Adapter#L1656-L1673](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1656-L1673)).
The handler
([Adapter#L13653-L13920](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13653-L13920)):

- `AskUserQuestion` → a "user_input" request in the UI; the answers go back as
  `{ behavior: "allow", updatedInput: { questions, answers } }`.
- `ExitPlanMode` → the plan markdown becomes a "proposed plan" artifact, and the tool is
  **denied** with "wait for the user's feedback". Approving the plan starts a new turn. After a
  denied `ExitPlanMode` the CLI stays in plan mode, so the next turn restores the opened mode with
  `setPermissionMode`
  ([Adapter#L14469-L14488](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14469-L14488)).
- In bypass mode, Claude's dangerous-`rm` safety reasons are turned into a deny message that tells
  the model not to work around the check.
- Other tools → approval request with the command itself as the prompt; the result is built by
  `permissionResultFromDecision`
  ([Adapter#L5103-L5163](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L5103-L5163)):
  `acceptForSession` re-targets Claude's `suggestions` to `destination: "session"` (or adds an
  `addRules` allow for the tool); decline with feedback becomes the deny message; cancel sets
  `interrupt: true`. Under an admin's mode ceiling, `setMode` suggestions are dropped.
- Approvals from subagents surface in the parent thread. Typing a reply while an approval is
  pending declines it with that feedback
  ([permission-modes.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/permission-modes.md)).
- MCP elicitations use the SDK's `onElicitation`, and generic dialogs `onUserDialog`
  ([Adapter#L13922-L14120](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13922-L14120)).
- t3code's own MCP tools are pre-approved through `allowedTools` (only read-only ones in read-only
  sandboxes); the user's MCP servers are not
  ([Adapter#L2944-L2990](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2944-L2990)).
- If Claude refuses bypass mode as root (stderr only), that is turned into a curated failure
  ([Adapter#L422-L423](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L422-L423)).

## 7. Models, effort and thinking

- **Catalog.** A bundled model catalog plus a remote-refreshed one, filtered by installed CLI
  version, merged with `init.models` and user custom models
  ([ClaudeModelCatalog.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeModelCatalog.ts),
  [Provider#L778-L800](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L778-L800)).
  Gateway model discovery (`CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY`) is honoured. Model slugs
  are routed through Claude's settings so aliases resolve the same way the CLI would
  ([ClaudeCodeModelRoutes.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeCodeModelRoutes.ts)).
- **Compile.** `compileClaudeModelSelection` returns the API model ID, `effort`
  (low / medium / high / xhigh / max, capped by `maxEffortLevel` from settings), flag settings
  (`alwaysThinkingEnabled`, `fastMode`, `ultracode`) and a "query identity" for reuse decisions
  ([claudeModelOptions.ts#L32-L81](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/claudeModelOptions.ts#L32-L81)).
  A custom model named like a built-in alias is pinned via
  `ANTHROPIC_DEFAULT_<ALIAS>_MODEL`.
- **Live change.** `setModel(apiModelId)` (only when the model changed) plus
  `applyFlagSettings(...)` on the running query
  ([Adapter#L14276-L14300](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L14276-L14300)).

## 8. MCP servers

- t3code runs its own HTTP MCP server per thread (orchestration, `send_to_user`, device tools,
  secrets) and registers it as `t3-code` with an `Authorization` header and a 65-minute tool
  timeout ([Adapter#L2940-L2990](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2940-L2990)).
- User-configured servers (stdio or HTTP, with pre-registered OAuth clients) are added the same way
  ([Adapter#L2996-L3030](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2996-L3030)).
- **Registered after init, not in options.** `mcpServers` is removed from the `query()` options and
  sent with `setMcpServers()` once `initializationResult()` resolves, "to keep [credentials] out of
  SDK argv and inherited command environments"
  ([Adapter#L1786](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1786),
  [Adapter#L1926-L1970](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1926-L1970)).
  Failed servers are logged by name only.
- The user's own Claude MCP config (`~/.claude.json`, project `.mcp.json`, claude.ai connectors)
  still loads in real sessions; it is excluded only in probes.
- **MCP OAuth** uses the `mcp_authenticate` control request to get an auth URL, then the user pastes
  the final redirect URL, which is sent with `mcp_oauth_callback_url`
  ([Adapter#L2212-L2240](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2212-L2240),
  [Adapter#L16054](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L16054)).

## 9. Git, worktrees, diffs and checkpoints

- **Worktrees** are a t3code concept: each thread runs in "local" or "worktree" mode, and the
  GitManager creates and prunes worktrees
  ([environment.ts#L57](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/packages/contracts/src/environment.ts#L57),
  [GitManager.ts#L1101-L1115](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/git/GitManager.ts#L1101-L1115)).
  Claude just receives `cwd` and `additionalDirectories`. Claude's `.claude/settings.local.json` is
  located at the main checkout root even from a worktree
  ([ClaudeHome.ts#L106-L147](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeHome.ts#L106-L147)).
- **Checkpoints** are git commits written with a scratch `GIT_INDEX_FILE`, `write-tree`,
  `commit-tree` and `update-ref` under `refs/t3/orchestration-v2/checkpoints/<scope>/<name>`
  ([CheckpointService.ts#L37](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/CheckpointService.ts#L37),
  [GitVcsDriver.ts#L1293](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/vcs/GitVcsDriver.ts#L1293),
  [GitVcsDriver.ts#L2183-L2260](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/vcs/GitVcsDriver.ts#L2183-L2260)).
  Turn diffs are diffs between checkpoint refs
  ([CheckpointDiffQuery.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/checkpointing/CheckpointDiffQuery.ts)).
- **Undo** = restore checkpoint files + rewind the Claude conversation (`resumeSessionAt`). File
  restore is refused unless the thread owns an isolated worktree
  ([CheckpointRestoreSafety.ts#L19-L25](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/CheckpointRestoreSafety.ts#L19-L25)).
- **Not used:** the SDK's `enableFileCheckpointing` / `rewindFiles` (no references in the repo).

## 10. Usage, rate limits and cost

Three separate sources.

**a) Live subscription limits (the main path).**

- Probe: `q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })`
  with its own timeout, so a slow usage call does not discard the init result
  ([Provider#L539-L573](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L539-L573)).
  A separate `usageOnly` probe refreshes limits without re-reading settings
  ([Driver#L338-L400](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L338-L400)).
- Mapping ([claudeUsageLimits.ts#L187-L233](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeUsageLimits.ts#L187-L233)):
  `rate_limits.five_hour` → "Session", `seven_day` → "Weekly", `model_scoped[]` → "Weekly · <model>"
  (read structurally; it is newer than the SDK types), `spend` / `extra_usage` → "Monthly spend",
  and `extra_usage.monthly_limit === 0` → a `zeroSpendCap` flag. `rate_limits_available: false`
  means "unsupported" (API-key accounts), not "failed". Percentages from `get_usage` are 0–100.
- Live updates: every `rate_limit_event` during a turn is converted (utilization there is 0–1;
  `resetsAt` is epoch seconds) and pushed into the provider snapshot
  ([claudeUsageLimits.ts#L166-L184](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeUsageLimits.ts#L166-L184),
  [Adapter#L11782-L11800](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L11782-L11800)).
  Model-scoped windows only block their own model (`windowLimitsModel`).
- Hitting a limit mid-turn: an assistant `error: "rate_limit"` without allowed overage records the
  window type and reset time; the result is classified as "usage limited" and the UI shows the
  window and reset time
  ([Adapter#L12260-L12273](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12260-L12273),
  [Adapter#L13276-L13285](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L13276-L13285)).
- Where it shows: composer limit chip, thread details card, `/usage-limits` slash command, a Usage
  page pooled across environments, and mobile widgets
  ([ComposerUsageLimits.tsx](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/web/src/components/chat/ComposerUsageLimits.tsx),
  [UsageLimits.tsx](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/web/src/components/usage/UsageLimits.tsx)).

**b) Reset credits (direct Anthropic HTTP, opt-in).**
[claudeResetCredits.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeResetCredits.ts)
reads `claudeAiOauth.accessToken` from `<config>/.credentials.json` — returning nothing on macOS,
where the token is in the Keychain
([#L194-L201](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeResetCredits.ts#L194-L201)) —
and calls `GET https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1` with
`anthropic-beta: oauth-2025-04-20` and a `claude-cli/<version> (external, cli)` user agent
([#L203-L216](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeResetCredits.ts#L203-L216)).
Redeeming posts to `/api/organizations/<orgUuid>/reset_rate_limits`, with the org UUID from
`.claude.json` `oauthAccount`
([#L285](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/claudeResetCredits.ts#L285)).
A coordinator serializes redemptions per config dir, reuses one request ID until Claude answers,
then re-probes
([Driver#L448-L513](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeDriver.ts#L448-L513)).
Everything that reads the sign-in (org ID, reset credits) is gated by a per-provider **usage access**
consent
([UsageAccessReads.tsx](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/web/src/components/usage/UsageAccessReads.tsx)).

**c) Token and cost history.** A transcript reader scans
`<CLAUDE_CONFIG_DIR>/projects/**/*.jsonl`, dedupes per-block repeats of one message, skips the
`<synthetic>` model, and counts advisor usage
([claudeUsage.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/claudeUsage.ts)).
Cost is an **API-equivalent estimate** from t3code's price table (user-overridable), not
`total_cost_usd` and not the subscription bill
([usagePricing.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/usage/usagePricing.ts),
[usage.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/usage.md)).
History is retained for 92 days, longer than Claude's 30-day cleanup.

**Context window.** Taken from `result.modelUsage[model].contextWindow` and per-model ledgers
(`modelUsage` is cumulative for the CLI process, so they diff it)
([ClaudeTurnTokenUsage.ts#L52-L150](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeTurnTokenUsage.ts#L52-L150)).

## 11. Images and attachments

`makeClaudeUserMessageWithAttachments`
([Adapter#L3647-L3830](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3647-L3830)):
images become base64 `image` blocks (MIME sniffed from bytes, restricted to supported types), PDFs
become base64 `document` blocks, and the prompt text also lists attachment file paths (the
attachments dir is in `additionalDirectories`, so Claude can `Read` them). A shared budget keeps the
request under Anthropic's 32 MB limit and 100 PDF pages; oversize attachments are left as paths only.

## 12. Slash commands, skills, plugins and hooks

- **Slash commands** come from `init.commands`, probed per workspace cwd on demand, with `/compact`
  always added and duplicates merged
  ([Provider#L383-L444](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L383-L444),
  [Provider#L632-L663](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/ClaudeProvider.ts#L632-L663)).
  They are sent as plain text prompts.
- **Skills** are discovered by t3code itself from `<config>/skills`, project `.claude/skills`,
  installed, marketplace and claude.ai-synced plugins
  ([ClaudeSkills.ts#L860](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeSkills.ts#L860)).
  Because Claude expands a skill only when `/name` starts the last text block, the prompt is split
  into leading text plus a final `/skill …` block
  ([ClaudeSkillDispatch.ts#L22](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/provider/Drivers/ClaudeSkillDispatch.ts#L22),
  [Adapter#L3415-L3440](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L3415-L3440)).
  Skills disabled in t3code are hidden with flag-level `skillOverrides: { name: "off" }`.
- **Hooks.** The user's Claude hooks run normally in real sessions (disabled only in probes).
  t3code registers two SDK hook callbacks: `SubagentStart` (injects device-tool instructions into
  native subagents) and `Stop` (goal handling)
  ([Adapter#L2607-L2613](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2607-L2613),
  [Adapter#L2807-L2816](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2807-L2816)).
  There is no UI to manage hooks.

## 13. Compaction

- `/compact` is always in the slash menu; `system/status` (`compacting`, `compact_result`) and
  `compact_boundary` drive a compaction item
  ([Adapter#L12285-L12360](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L12285-L12360)).
- `autoCompactWindow` setting → `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in flag settings `env`
  ([Adapter#L2695-L2730](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2695-L2730)).
- **Idle compaction** for threads over 200k tokens: offer a "Compact" chip once Claude's prompt
  cache has expired (about 1 h on subscriptions, 5 min on API), or send `/compact` just before it
  expires
  ([IdleCompaction.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/IdleCompaction.ts),
  [providers-claude.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/providers-claude.md)).

## 14. Error handling and recovery (selected)

- CLI that exits before its first message: wait for stderr to drain, map the known root refusal to
  a curated message, log any other stderr but keep it out of the turn error
  ([Adapter#L2030-L2065](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L2030-L2065)).
- Boot or MCP registration timeout: SIGKILL the owned child, await its exit, dispose the query,
  retry with a fresh session ID
  ([Adapter#L1984-L2010](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1984-L2010)).
- Missing transcript on resume, stale binary after update, background work blocking a process
  replacement, ExitPlanMode left in plan mode, auth failure, 403, rate limit, version-rewriting
  proxies: each has dedicated handling (see the sections above).
- A large recorded-replay test kit exists for the adapter
  ([ClaudeAdapterV2.testkit.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.testkit.ts),
  [record-claude-agent-sdk-replay-fixture.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/scripts/record-claude-agent-sdk-replay-fixture.ts)).

## 15. Other notable features

- **Text generation** (titles, commit messages, PR text, review guides) runs
  `claude -p --output-format json --json-schema <schema> --model … --tools "" --disable-slash-commands --permission-mode dontAsk --strict-mcp-config`,
  switching to stream-json input when images are attached
  ([ClaudeTextGeneration.ts#L328-L365](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/textGeneration/ClaudeTextGeneration.ts#L328-L365)).
- **Import of existing Claude Code CLI sessions** from transcripts on the welcome page
  ([AgentSessionScanner.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/project/AgentSessionScanner.ts),
  [AgentSessionImporter.ts](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/project/AgentSessionImporter.ts)).
- **Prompt suggestions** (`promptSuggestions: true`), offered only while the finished turn is still
  the latest
  ([Adapter#L11746-L11768](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L11746-L11768)).
- **Session rename** syncs t3code's thread title to Claude via a `rename_session` control request.
- **Claude in Chrome** via `--chrome` launch argument; **OpenRouter / local routers** via a separate
  instance with its own config dir
  ([providers-claude.md](https://github.com/pingdotgg/t3code/blob/0353e276be35d8ab1a84d0d009db8c5bb7388cdd/docs/user/providers-claude.md)).

## What t3code does not do

- No in-app Claude subscription login (no OAuth/PKCE flow, no `setup-token` capture). Login is
  `claude auth login` in a terminal.
- No storage or refresh of Anthropic OAuth tokens; it reads the access token only for reset credits,
  and only off macOS.
- No use of Claude's file checkpointing (`enableFileCheckpointing`, `rewindFiles`).
- No hook management UI; no custom subagent definitions passed through `agents`.
- No cost from `total_cost_usd`; costs are API-equivalent estimates from token counts.
- Claude in Chrome is not supported with API keys, `setup-token`, Bedrock/Vertex or WSL (their docs).
- Through the ACP path (`claude-agent-acp`), no native conversation rewind; rollback starts a fresh
  session with the kept history.

## Lessons for plugin-claude

plugin-claude drives Claude Code over ACP via `@agentclientprotocol/claude-agent-acp`. That adapter
wraps the same Agent SDK, so most mechanisms above exist one layer down; the question is which are
reachable through ACP.

1. **Auth: probe instead of guessing.** t3code learns sign-in state, plan and email from the SDK
   `initialize` result with a prompt that never yields, so no API request is made. Over ACP the
   nearest signals are `initialize` `authMethods` and auth errors on `session/new` or
   `session/prompt`; a cheap local probe through the SDK (or a helper in the agent sidecar) gives
   richer, faster status. Map `authentication_failed` and HTTP 403 to separate, curated messages.
2. **Usage: prefer the CLI's `get_usage` over our own HTTP call.** plugin-claude calls
   `/api/oauth/usage` with the token itself. t3code avoids that for limits: the CLI's control
   request reads a Keychain login's limits, and `rate_limit_event`s give live updates mid-turn. A
   `claude setup-token` token carries only the `user:inference` scope, and the plan-limit reads need
   `user:profile`, so for a setup-token session the streamed events may be the only source; that is
   unverified. It also handles `model_scoped`, `spend` / `extra_usage` and
   `rate_limits_available: false` (API keys). Note the units: 0–100 from `get_usage`, 0–1 in
   `rate_limit_event`. If ACP does not forward these, a sidecar-side SDK probe is the clean source.
3. **Config dir, not HOME.** For several accounts, isolate with `CLAUDE_CONFIG_DIR`; changing
   `HOME` hides the macOS Keychain login.
4. **Strip parent-session env vars** (`CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`,
   `CLAUDE_CODE_MESSAGING_*`, `CLAUDE_EFFORT`, …) and `ELECTRON_RUN_AS_NODE` before spawning, and
   set `CLAUDE_CODE_ENTRYPOINT`.
5. **Keep MCP credentials out of argv and env.** Register MCP servers after init through a control
   request, not in launch options.
6. **Permissions.** Map modes explicitly (including `dontAsk` and `auto`), read
   `disableBypassPermissionsMode` / `disableAutoMode` so the UI does not offer refused modes, treat
   `ExitPlanMode` as a plan artifact (deny, then restore the mode), and send "always allow" as
   session-scoped `PermissionUpdate`s. ACP's `session/request_permission` options cover
   allow/deny/always; plan capture and `AskUserQuestion` depend on what the ACP adapter exposes.
7. **Resume correctness.** Set `CLAUDE_CODE_RESUME_INTERRUPTED_TURN` only when the transcript does
   not end on a failed request; detect "No conversation found with session ID"; retry a timed-out
   boot under a new session ID.
8. **Rewind and fork** need `resumeSessionAt` and `forkSession` — the features t3code says ACP
   agents lack. If plugin-claude wants undo, it needs either an ACP extension or its own checkpoint
   scheme (t3code's git-ref snapshots are a good model, and they are agent-independent).
9. **Scale of effort.** The SDK route gave t3code full fidelity, but `ClaudeAdapterV2.ts` is
   16.5k lines of mostly recovery and edge cases. ACP moves much of that into
   `claude-agent-acp`. A hybrid fits plugin-claude best: ACP for the session, plus a thin direct-SDK
   (or CLI) side channel for probe, usage and auth status.
