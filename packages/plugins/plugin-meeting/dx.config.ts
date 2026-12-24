//
// Copyright 2025 DXOS.org
//

import * as ActivationEvent from '@dxos/app-framework/ActivationEvent';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsEvents from '@dxos/plugin-calls/CallsEvents';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as RoutineEvents from '@dxos/plugin-routine/RoutineEvents';
import * as SpaceCapability from '@dxos/plugin-space/SpaceCapability';
import { trim } from '@dxos/util';

import { MeetingNamespace } from './src/namespace.ts';
import * as MeetingCapabilities from './src/types/MeetingCapabilities.ts';
import * as MeetingEvents from './src/types/MeetingEvents.ts';
import type * as Settings from './src/types/Settings.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig<Settings.MeetingOptions> = Plugin.config<Settings.MeetingOptions>({
  plugin: {
    key: MeetingNamespace.key,
    name: 'Meetings',
    author: 'DXOS',
    description: trim`
      Comprehensive meeting management that captures notes, generates real-time transcriptions, and produces AI-powered summaries of every session.
      Each meeting record stores an ISO-timestamped creation time, a list of participant identities, and three linked documents: a live transcript feed, a freeform markdown notes editor, and an AI-generated summary.

      The plugin integrates with the Calls plugin so that enabling transcription during a call writes each participant's native RealtimeKit transcript segments to a transcript object in ECHO, and synchronises the active meeting identity across all peers in the session.
      Participants can switch which meeting is active at any time, and the call layer propagates the selection via a typed activity payload so every peer stays in sync.

      AI summarisation sends the combined transcript and notes content to a language model, which returns a structured markdown document containing key discussion points, verbatim quotes, and a checklist of clearly assigned action items.
      The summary is written back to ECHO and replicated to all peers; the meeting article view displays a generate button on first use and a regenerate button once a summary exists.
    `,
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-meeting',
    icon: { key: 'ph--handshake--regular', hue: 'yellow' },
    spec: 'PLUGIN.mdl',
    tags: ['labs'],
    // The call, the transcript it creates and the notes and summary editors come from these plugins.
    dependsOn: ['org.dxos.plugin.calls', 'org.dxos.plugin.transcription', 'org.dxos.plugin.markdown'],
    // TODO(wittjosiah): Needs new screenshots.
    screenshots: [{ dark: 'https://media.dxos.network/plugin-details-calls-dark.png' }],
  },
  modules: [
    AppCapability.appGraphBuilder(
      () => import('./src/capabilities/app-graph-builder.ts', { with: { type: 'module-url' } }),
      {
        // Call manager read optionally in the body (absence-guarded atom) — see plugin-thread's note.
        requires: [MeetingCapabilities.State, Capabilities.OperationInvoker],
        // It reads the meeting state, which only the app has (see `MeetingState`).
        environments: ['browser', 'node', 'tauri'],
      },
    ),
    Capability.lazyModule(
      'CallExtension',
      {
        requires: [MeetingCapabilities.State, CallsCapabilities.Manager],
        provides: [CallsCapabilities.ParticipantStatus],
        // The module subscribes to the call manager, which rides the client-initialized event, so the two
        // features starting is not enough for the pull to find it.
        activatesOn: ActivationEvent.allOf(CallsEvents.Start, MeetingEvents.Start, ClientEvents.Initialized),
        // It needs the app's meeting state and plays cues, neither of which EDGE's plugin host has.
        environments: ['browser', 'node', 'tauri'],
      },
      () => import('./src/capabilities/call-extension.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'MeetingCallMenu',
      {
        requires: [CallsCapabilities.Manager, Capabilities.OperationInvoker],
        provides: [CallsCapabilities.CallMenu],
        activatesOn: ActivationEvent.allOf(CallsEvents.Start, MeetingEvents.Start, ClientEvents.Initialized),
      },
      () => import('./src/capabilities/call-menu.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'AutoTranscription',
      {
        requires: [
          CallsCapabilities.Manager,
          CallsCapabilities.MediaService,
          MeetingCapabilities.SettingsAtom,
          Capabilities.OperationInvoker,
        ],
        provides: [],
        activatesOn: ActivationEvent.allOf(CallsEvents.Start, MeetingEvents.Start, ClientEvents.Initialized),
        environments: ['browser', 'node', 'tauri'],
      },
      () => import('./src/capabilities/auto-transcription.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'MeetingSettings',
      { provides: [MeetingCapabilities.SettingsAtom], activatesOn: MeetingEvents.Start },
      () => import('./src/capabilities/settings.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'MeetingState',
      {
        requires: [Capabilities.AtomRegistry],
        provides: [MeetingCapabilities.State],
        activatesOn: MeetingEvents.Start,
        // The app's meeting state needs the app's atom registry, which EDGE's plugin host does not provide.
        environments: ['browser', 'node', 'tauri'],
      },
      () => import('./src/capabilities/state.ts', { with: { type: 'module-url' } }),
    ),
    // EDGE hosts the meeting participant in this bundle, and serves it calls-service through the adapter.
    AppCapability.durableOperation(
      () => import('./src/capabilities/durable-operation.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'MeetingCallsWire',
      {
        provides: [Capabilities.HostServiceAdapter],
        activatesOn: ActivationEvents.Startup,
        environments: ['workerd'],
      },
      () => import('./src/capabilities/calls-wire.ts', { with: { type: 'module-url' } }),
    ),
    SpaceCapability.createObject(() => import('./src/capabilities/create-object.ts', { with: { type: 'module-url' } })),
    AppCapability.operationHandler(
      () => import('./src/capabilities/operation-handler.ts', { with: { type: 'module-url' } }),
      {
        activatesOn: ActivationEvents.Idle,
      },
    ),
    Capability.lazyModule(
      'RoutineTemplates',
      { provides: [RoutineCapabilities.Template], activatesOn: RoutineEvents.Start },
      () => import('./src/capabilities/routine-templates.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.pluginAsset({
      pluginId: MeetingNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
    AppCapability.surface(() => import('./src/capabilities/react-surface.ts', { with: { type: 'module-url' } }), {
      roles: [AppSurface.Article],
    }),
    AppCapability.schema(() => import('./src/capabilities/schema.ts', { with: { type: 'module-url' } })),
    AppCapability.skillDefinition(
      () => import('./src/capabilities/skill-definition.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
  ],
});

export const { meta, make } = config;

export default config;
