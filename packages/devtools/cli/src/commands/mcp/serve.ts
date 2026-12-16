//
// Copyright 2026 DXOS.org
//

import * as McpProtocol from 'effect/ai/McpProtocol';
import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as References from 'effect/References';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppActivationEvents from '@dxos/app-toolkit/AppActivationEvents';
import { CommandConfig } from '@dxos/cli-util';
import { DXOS_VERSION } from '@dxos/client';
import { Registry } from '@dxos/echo';
import { log } from '@dxos/log';
import { McpServer } from '@dxos/mcp-server';
import * as LocalUpload from '@dxos/mcp-server/LocalUpload';
import * as FileSkill from '@dxos/plugin-file/FileSkill';
import * as StagedUpload from '@dxos/plugin-file/StagedUpload';
import * as ObservabilityCapabilities from '@dxos/plugin-observability/ObservabilityCapabilities';
import * as ProjectsEvents from '@dxos/plugin-projects/ProjectsEvents';
import * as PluginStorage from '@dxos/plugin-registry/PluginStorage';

import { workerSandbox } from '../../util/index.ts';
import { analyticsStdio } from './analytics.ts';
import { handshakeAttribution } from './legacy-initialize-analytics.ts';
import { makeLocalServer } from './local-server.ts';
import { SpaceToolkit, spaceHandlers } from './space-tools.ts';
import { WATCH_CHILD_ENV, formatReady } from './watch-protocol.ts';

/**
 * Names of the statically-defined tools; the projection refuses to build if one of them collides
 * with a name it defines. The operation verbs are not tools at all, but rows `queryOperations`
 * returns and `invokeOperation` dispatches; these are what an operation cannot reach. `whoami`
 * reports the session's identity, which EDGE resolves from an OAuth grant rather than a local
 * client, and `createUpload` / `createDownload` mint URLs on a listener owned by this process.
 */
const STATIC_TOOL_NAMES = ['whoami', 'createUpload', 'createDownload'] as const;

declare global {
  /**
   * Substituted with `true` by the `define` in `scripts/build.ts`, so only the compiled binary sees
   * it; running from source leaves it `undefined`. A global rather than an env var because the
   * substitution happens while bun bundles, and because nothing should be able to flip it from the
   * environment. It selects the watch strategy: a binary has no sources for `bun --watch` to track,
   * so it supervises a copy of itself and watches its dev-installed plugins instead.
   */
  // eslint-disable-next-line no-var
  var DX_CLI_BUNDLED: boolean | undefined;
}

/**
 * What `--watch` reloads on differs by build, so the description does too: from source the whole
 * imported graph is live, while the binary can only change through its dev-installed plugins.
 */
const watchOption = Options.Boolean('watch').pipe(
  Options.withDescription(
    globalThis.DX_CLI_BUNDLED
      ? 'Restart the server when a dev-installed plugin changes.'
      : 'Restart the server when sources change.',
  ),
  Options.withDefault(false),
);

/**
 * Directories of the profile's dev-installed plugins — the only on-disk code a running server can
 * see change. A `copy` install is a snapshot the CLI owns and only `add` rewrites, and a
 * compiled-in plugin cannot change at all, so neither is worth a watch.
 */
const devPluginPaths = Effect.gen(function* () {
  const { profile } = yield* CommandConfig;
  const records = (yield* PluginStorage.loadPlugins({ profile })) ?? [];
  return records.flatMap((record) =>
    PluginStorage.isRecordEnabled(record) && record.source?.kind === 'link' ? [record.source.path] : [],
  );
});

/**
 * Off by default: scripts run on a worker thread with this process's authority, which an agent driving this
 * server over stdio already holds, but a caller should still choose to hand it a code interpreter.
 */
const codeModeOption = Options.Boolean('code-mode').pipe(
  Options.withDescription(
    "Also serve runScript, which runs agent-written JavaScript against a space's database and the operations.",
  ),
  Options.withDefault(false),
);

export const serve = Command.make(
  'serve',
  { watch: watchOption, codeMode: codeModeOption },
  Effect.fn(function* ({ watch, codeMode }) {
    if (watch) {
      // Imported here rather than at the top so the supervisor is absent from the module graph of
      // the child it supervises, which would otherwise reload itself on every one of its own edits.
      const { runWatchSupervisor } = yield* Effect.promise(() => import('./watch.ts'));
      return yield* runWatchSupervisor();
    }

    const manager = yield* Capability.get(Capabilities.PluginManager);
    // Building the command tree only fires `Startup`; operation handlers default to `Idle` and
    // skill definitions to `AssistantStart`, so without both the projected surface is empty.
    yield* manager.activate(ActivationEvents.Idle);
    yield* manager.activate(AppActivationEvents.AssistantStart);
    yield* manager.activate(ProjectsEvents.Start);

    const uploads = new LocalUpload.Stage();
    const server = yield* makeLocalServer({
      // FilePlugin is not activated here (it is mostly UI), so its skill is served directly — without
      // it no skill owns `file.createFromUpload` and the operation is invisible to the caller.
      skills: [FileSkill],
      overrides: [StagedUpload.createFromUploadHandler(uploads), StagedUpload.resolveDownloadHandler(uploads)],
    });
    // stdout carries the protocol, so progress goes to the log (stderr).
    log.info('serving MCP over stdio', { spaces: server.host.spaceIds.length });

    // Optional: the observability plugin is disableable, and a profile that turned it off still
    // serves — it just reports nothing.
    const observability = Option.getOrUndefined(yield* Capability.getOption(ObservabilityCapabilities.Observability));
    const capture = observability && (yield* observability.isAvailable('mcp')) ? observability.mcp : undefined;
    const stdio = capture
      ? McpServer.stdio.pipe(
          Layer.provide(
            analyticsStdio(capture, [
              // TODO(wittjosiah): Remove when dx mcp serve drops 2025-era MCP support.
              handshakeAttribution,
            ]),
          ),
        )
      : McpServer.stdio;

    const staticToolkits = Layer.mergeAll(
      McpServer.toolkit(SpaceToolkit).pipe(Layer.provide(SpaceToolkit.toLayer(spaceHandlers(server)))),
      McpServer.toolkit(LocalUpload.UploadToolkit).pipe(
        Layer.provide(LocalUpload.UploadToolkit.toLayer(LocalUpload.handlers(uploads))),
      ),
      McpServer.toolkit(McpServer.DownloadToolkit).pipe(
        Layer.provide(
          McpServer.DownloadToolkit.toLayer(LocalUpload.downloadHandlers(uploads, server.registry, server.host)),
        ),
      ),
    );

    // Written before the transport blocks: the child's stdin is a pipe, so anything the supervisor
    // sends on the strength of this line waits in the buffer until the server reads it.
    if (process.env[WATCH_CHILD_ENV]) {
      process.stderr.write(`${formatReady({ watch: yield* devPluginPaths })}\n`);
    }

    return yield* Layer.launch(
      Layer.mergeAll(
        McpServer.layer({
          reservedToolNames: STATIC_TOOL_NAMES,
          script: codeMode
            ? { sandbox: workerSandbox(server.client), processes: yield* Capability.get(Capabilities.ProcessManager) }
            : undefined,
        }).pipe(
          Layer.provide(
            Layer.mergeAll(
              Layer.succeed(Registry.Service, server.registry),
              Layer.succeed(McpServer.Host, server.host),
            ),
          ),
        ),
        staticToolkits,
      ).pipe(
        Layer.provide(
          McpServer.layerStdio({
            name: McpServer.identity.name,
            version: DXOS_VERSION,
            protocols: [
              // TODO(wittjosiah): Remove when dx mcp serve drops 2025-era MCP support.
              // First, because a request carrying no version before `initialize` falls back to the first adapter.
              McpProtocol.v2025_06_18,
              McpProtocol.v2026_07_28,
            ],
          }),
        ),
        Layer.provide(stdio),
      ),
    ).pipe(Effect.ensuring(Effect.promise(() => uploads.close())));
  }),
).pipe(
  Command.withDescription("Run the DXOS MCP server locally over stdio, against this profile's identity and spaces."),
  // stdout carries the protocol, so Effect's logger, which reports tool defects, writes to stderr.
  Command.provideSync(References.LogToStderr, true),
);
