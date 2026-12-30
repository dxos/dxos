#!/usr/bin/env node

//
// Copyright 2025 DXOS.org
//

import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import * as Cause from 'effect/Cause';
import * as Command from 'effect/cli/Command';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Logger from 'effect/Logger';
import * as Option from 'effect/Option';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Cli from '@dxos/app-framework/Cli';
import * as AppMigrations from '@dxos/app-toolkit/AppMigrations';
import { unrefTimeout } from '@dxos/async';
import { CommandConfig } from '@dxos/cli-util';
import { ConfigService, DXOS_VERSION, fromConfig } from '@dxos/client';
import { DEFAULT_PROFILE, DXEnv } from '@dxos/client-protocol';
import { JsonOutput, deus } from '@dxos/deus/cli';
import { LogLevel, LogProcessorType, levels, log } from '@dxos/log';
import * as Observability from '@dxos/observability/Observability';
import * as PluginLoader from '@dxos/plugin-registry/PluginLoader';
import * as PluginStorage from '@dxos/plugin-registry/PluginStorage';

import {
  admin,
  chat,
  commandConfigLayer,
  debug,
  dx,
  evaluateCommand,
  fn,
  hub,
  mailbox,
  mcp,
  reflect,
  repl,
  reset,
  session,
} from './commands/index.ts';
import { getCore, getDefaults, getPlugins } from './commands/plugin-defs.ts';
import { setDispatcher } from './dispatcher.ts';
import { needsHost, openHost } from './host.ts';
import {
  commandPath,
  flushObservability,
  identifySession,
  initializeObservability,
  observabilityNamespace,
} from './observability.ts';
import { bundleDescriberLayer, installStderrFilter, registerSharedScope } from './util/index.ts';

// Filter background `warnAfterTimeout` chatter out of stderr for the lifetime
// of the process. The warnings come from eager space initialisation in
// ClientPlugin and similar — they're noise to a user running e.g.
// `dx space list`. Set DX_KEEP_WARNINGS=1 to opt out.
if (!process.env.DX_KEEP_WARNINGS) {
  installStderrFilter();
}

/** Root flags whose value is a separate token, so the value is not mistaken for a command. */
const ROOT_FLAGS_TAKING_A_VALUE = new Set(['--config', '-c', '--logLevel', '-l', '--profile', '-p', '--timeout']);

/** The command tokens, with root flags and their values removed. */
const commandTokens = (argv: readonly string[]): string[] => {
  const path: string[] = [];
  for (let i = 0; i < argv.length && path.length < 2; i++) {
    const token = argv[i];
    if (!token.startsWith('-')) {
      path.push(token);
    } else if (ROOT_FLAGS_TAKING_A_VALUE.has(token)) {
      i++;
    }
  }
  return path;
};

/** True for `dx mcp serve`, with or without `--watch`: stdout carries the MCP protocol. */
const isMcpServe = (argv: readonly string[]): boolean => {
  const [command, subcommand] = commandTokens(argv);
  return command === 'mcp' && subcommand === 'serve';
};

let filter = LogLevel.ERROR;
const level = process.env.DX_DEBUG;
if (level) {
  filter = levels[level] ?? LogLevel.ERROR;
}
// Chosen before plugins boot, since activation logs ahead of any command handler.
log.config({
  filter,
  // `dx mcp serve` writes the protocol to stdout, so it logs only through the processors
  // observability installs.
  ...(isMcpServe(process.argv.slice(2)) ? { processor: LogProcessorType.NOOP } : {}),
});

// Before any command can create a space: an unset `Migrations.targetVersion` stamps no version, and
// Composer then reports the space as pending migration.
AppMigrations.define();

let leaksTracker: any;
if (process.env.DX_TRACK_LEAKS) {
  const wtf = await import('wtfnode');
  leaksTracker = wtf;
}

const EXIT_GRACE_PERIOD = 1_000;
const FLUSH_TIMEOUT = 500;
const FORCE_EXIT = true;
const CLI_CONFIG = {
  version: DXOS_VERSION,
};

/**
 * Reads a root flag straight off `process.argv`.
 *
 * `--profile` and `--config` have to be known *before* the command tree is built, because they
 * select which plugins and config the tree is assembled from — and v4's CLI exposes no way to parse
 * a command's flags without also running it. Only the long form and its single-letter alias are
 * recognized, which is what `dx --help` documents.
 */
const readRootFlag = (name: string, alias: string): string | undefined => {
  const argv = process.argv.slice(2);
  for (let index = 0; index < argv.length; ++index) {
    const arg = argv[index];
    if (arg === `--${name}` || arg === `-${alias}`) {
      return argv[index + 1];
    }
    if (arg.startsWith(`--${name}=`)) {
      return arg.slice(name.length + 3);
    }
  }
  return undefined;
};

/**
 * True for `dx mcp serve --watch`, which is dispatched before anything else is built.
 *
 * The supervisor only proxies stdio to a child that does the real work, so booting the plugin
 * layer and command tree for it would pay the CLI's whole startup twice in sequence — measured at
 * 6.5s to 11s warm, and far worse cold, which pushes the first connection past an MCP client's
 * startup timeout and reads as a hang.
 */
const isWatchSupervisor = (argv: readonly string[]): boolean => {
  if (argv.includes('--help') || argv.includes('-h')) {
    return false;
  }
  // Bare `--watch` only: `--watch=false` means watch OFF, and any `--watch=…` form is left to the
  // real parser — a miss costs a slow start via `serve.ts`'s own branch, never wrong behavior.
  return isMcpServe(argv) && argv.includes('--watch');
};

const program = Effect.gen(function* () {
  const argv = process.argv.slice(2);

  // Before `ConfigService.load` and the command tree: see `isWatchSupervisor`. `serve.ts` keeps an
  // equivalent branch so a miss here degrades to a slow start rather than an unknown flag.
  if (isWatchSupervisor(argv)) {
    const { runWatchSupervisor } = yield* Effect.promise(() => import('./commands/mcp/watch.ts'));
    return yield* runWatchSupervisor();
  }

  const profile = readRootFlag('profile', 'p') ?? DXEnv.get(DXEnv.PROFILE, DEFAULT_PROFILE);
  const configPath = readRootFlag('config', 'c');
  const localConfig = yield* ConfigService.load({ config: Option.fromNullishOr(configPath), profile });
  // Before the plugins, which read the network services to use from the config they are built with.
  const hostName = DXEnv.get(DXEnv.HOST);
  const host = hostName && needsHost(argv) ? yield* openHost(hostName, localConfig) : undefined;
  const config = host?.config ?? localConfig;

  // `undefined` means the profile has never been configured; an empty array means the user
  // turned everything optional off, which must not be re-seeded with the defaults.
  const records = yield* PluginStorage.loadPlugins({ profile });
  const enabled = records?.filter(PluginStorage.isRecordEnabled).map((record) => record.id) ?? getDefaults();
  // Third-party installs register as lazy stubs built from the metadata cached at install time, so
  // a `dx` invocation imports a plugin's code only once something enables it.
  const installed = PluginLoader.makeInstalledPlugins(records ?? []);
  const overridden = new Set(installed.map((plugin) => plugin.meta.profile.key));
  // Must precede any plugin import so a third-party plugin's bare specifiers resolve to the host's
  // module instances rather than its own copies.
  registerSharedScope({ enabled: installed.length > 0 });

  const namespace = observabilityNamespace(profile);
  const installationId = yield* Effect.promise(() => Observability.getInstallationId(namespace));
  const observabilityInstance = yield* initializeObservability({ config, namespace, distinctId: installationId });

  const { command, layer: pluginLayer } = yield* Cli.createCliApp({
    rootCommand: dx,
    subCommands: [
      repl,
      reset,

      // TODO(wittjosiah): Factor out.
      //   Currently would require standalone plugins due to clash between solid & react compilation.
      //   Either create cli-specific plugins for these or wait until assistant/script plugins are built w/ Solid.
      // Note: ClientPlugin already contributes ClientService via its layer, so we don't need to provide it again.
      chat,
      evaluateCommand,
      fn,
      mailbox,
      mcp,
      session,

      // TODO(burdon): Admin-only. Where should these commands live?
      admin,
      debug,
      deus,
      hub,
      reflect,
    ],
    // Installs come first, and the builtin they claim is dropped rather than left as an
    // unreachable duplicate: both the manager's lookup and the CLI's plugin loader take the first
    // match by key, so `add --dev` only overrides a builtin if its plugin precedes that builtin.
    plugins: [
      ...installed,
      ...getPlugins({
        config,
        services: host?.services,
        namespace,
        observability: () => Promise.resolve(observabilityInstance),
        // Only a command that uses the client initializes it, so the session is attributed then.
        identify: (client) =>
          identifySession(observabilityInstance, client, namespace, installationId).catch((error) =>
            log('session identification failed', { error }),
          ),
      }).filter((plugin) => !overridden.has(plugin.meta.profile.key)),
    ],
    enabled,
    core: getCore(),
  });

  // Built once in the program scope, so each `Effect.provide(layer)` — both the top-level command
  // and every REPL dispatch — reuses the already-constructed services (ClientPlugin, Config, etc.)
  // instead of rebuilding them per invocation.
  // `dx deus` reads the root `--json` through its own reference, since the shared flag consumes the subcommand's.
  const deusJsonLayer = Layer.effect(
    JsonOutput,
    Effect.gen(function* () {
      return (yield* CommandConfig).json;
    }),
  ).pipe(Layer.provide(commandConfigLayer(argv)));
  const context = yield* Layer.build(
    Layer.mergeAll(pluginLayer, fromConfig(config), commandConfigLayer(argv), deusJsonLayer, bundleDescriberLayer),
  );
  const layer = Layer.succeedContext(context);

  const manager = yield* Capability.get(Capabilities.PluginManager).pipe(Effect.provide(layer));
  yield* manager.activate(ActivationEvents.Idle);

  // Register in-process dispatcher so `repl` can reuse the already-built
  // command tree and plugin layer instead of spawning a child `dx` process
  // per command. See src/dispatcher.ts.
  // NOTE: The final `as` matches the same Effect type-system workaround
  // applied at the outer `program` scope — `Command.run`'s inferred
  // `Requirements` channel becomes overly restrictive even when the layer
  // provides everything.
  setDispatcher(
    (argv) =>
      Command.runWith(command, CLI_CONFIG)(argv).pipe(Effect.provide(layer)) as Effect.Effect<void, unknown, never>,
  );

  const startedAt = Date.now();
  // `runWith` takes the ARGUMENTS, not the raw argv — passing `process.argv` makes the interpreter
  // path the first token, which parses as an unknown subcommand.
  return yield* Command.runWith(
    command,
    CLI_CONFIG,
  )(argv).pipe(
    Effect.provide(layer),
    // A call to an app that has gone away is never answered.
    Effect.raceFirst(host?.lost ?? Effect.never),
    Effect.onExit((exit) =>
      Effect.sync(() =>
        observabilityInstance.events.captureEvent('cli.command', {
          command: commandPath(command, argv),
          ok: Exit.isSuccess(exit),
          durationMs: Date.now() - startedAt,
        }),
      ),
    ),
    Effect.ensuring(flushObservability(observabilityInstance, FLUSH_TIMEOUT)),
  );
}).pipe(
  Effect.provide(Layer.mergeAll(BunServices.layer, Logger.layer([Logger.consolePretty()]))),
  Effect.scoped,
  // Work around Effect type system limitation where Requirements type becomes overly restrictive.
) as Effect.Effect<void, unknown>;

BunRuntime.runMain(program, {
  teardown: (exit, onExit) => {
    const exitCode = Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause) ? 1 : 0;
    onExit(exitCode);
    if (FORCE_EXIT) {
      process.exit(exitCode);
    } else {
      const timeout = setTimeout(() => {
        log.error('Process did not exit within grace period. There may be a leak.');
        if (process.env.DX_TRACK_LEAKS) {
          leaksTracker.dump();
        } else {
          log.error('Re-run with DX_TRACK_LEAKS=1 to dump information about leaks.');
        }
      }, EXIT_GRACE_PERIOD);

      // Don't block process exit.
      unrefTimeout(timeout);
    }
  },
});
