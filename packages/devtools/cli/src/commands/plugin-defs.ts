//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as Plugin from '@dxos/app-framework/Plugin';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { type Client, type Config } from '@dxos/client';
import { type ClientServicesProvider } from '@dxos/client-protocol';
import { Blob } from '@dxos/echo';
import type * as Observability from '@dxos/observability/Observability';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as ChessPlugin from '@dxos/plugin-chess/ChessPlugin';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as DocumentPlugin from '@dxos/plugin-document/DocumentPlugin';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as ObservabilityPlugin from '@dxos/plugin-observability/ObservabilityPlugin';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as RegistryPlugin from '@dxos/plugin-registry/RegistryPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SamplePlugin from '@dxos/plugin-sample/SamplePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import { File } from '@dxos/types';

export type PluginConfig = {
  config?: Config;
  /** Client services to use instead of starting the CLI's own. */
  services?: ClientServicesProvider;
  namespace: string;
  observability: () => Promise<Observability.Observability>;
  isDev?: boolean;
  isLabs?: boolean;
  isStrict?: boolean;
  /** Attributes the session to the profile's identity once the client has initialized. */
  identify?: (client: Client) => Promise<void>;
};

/**
 * Plugins `dx` pins on: always enabled, never disableable.
 *
 * Supplied explicitly rather than inherited from each plugin's `system` tag, because that tag is
 * declared once in a plugin's `dx.config.ts` for every host — so the tag alone made `observability`,
 * `connector` and `routine` non-disableable in the CLI purely because they are non-disableable in
 * Composer. Only these four are load-bearing for `dx` itself: the client every command reaches for,
 * the registry that contributes `dx plugin` (disabling it would strand the user with no way back),
 * spaces, and the process manager.
 */
export const getCore = (): string[] => [
  ClientPlugin.meta.profile.key,
  ProcessManagerPlugin.meta.profile.key,
  RegistryPlugin.meta.profile.key,
  SpacePlugin.meta.profile.key,
];

/**
 * Plugins enabled on a profile that has never been configured. Everything here is disableable;
 * `getCore` is added on top by the manager.
 *
 * Chess and Sample are deliberately absent: they are demos, and a fresh `dx --help` should list
 * work verbs rather than a chess game. `dx plugin enable` turns them on.
 */
export const getDefaults = (): string[] => [
  // Declared in Projects' `dependsOn`, so it is enabled whenever Projects is.
  AssistantPlugin.meta.profile.key,
  ConnectorPlugin.meta.profile.key,
  IllustratorPlugin.meta.profile.key,
  InboxPlugin.meta.profile.key,
  DocumentPlugin.meta.profile.key,
  ObservabilityPlugin.meta.profile.key,
  ProjectsPlugin.meta.profile.key,
  RoutinePlugin.meta.profile.key,
  TasksPlugin.meta.profile.key,
];

export const getPlugins = ({ config, services, namespace, observability, identify }: PluginConfig): Plugin.Plugin[] => {
  return [
    // Declared in Projects' `dependsOn`; the manager refuses to resolve Projects without it.
    AssistantPlugin.make(),
    ChessPlugin.make(),
    // Initialized on first use, so a command that never touches the client neither waits for it nor
    // fails with it.
    // `File` and `Blob` are FilePlugin's types, and FilePlugin is not loaded here (it is mostly UI);
    // without them `file.createFromUpload` from `dx mcp serve` fails with `Schema not registered`.
    ClientPlugin.make({
      config,
      services,
      initializeOnUse: true,
      types: [File.File, Blob.Blob],
      onClientInitialized: identify ? ({ client }) => Effect.promise(() => identify(client)) : undefined,
    }),
    ConnectorPlugin.make(),
    IllustratorPlugin.make(),
    InboxPlugin.make(),
    DocumentPlugin.make(),
    ObservabilityPlugin.make({ namespace, observability }),
    ProcessManagerPlugin.make(),
    ProjectsPlugin.make(),
    RegistryPlugin.make(),
    RoutinePlugin.make(),
    SamplePlugin.make(),
    SpacePlugin.make({ observability: true }),
    TasksPlugin.make(),
  ];
};
