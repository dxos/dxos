//
// Copyright 2024 DXOS.org
//

import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { type AiService } from '@dxos/ai';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import type * as Plugin from '@dxos/app-framework/Plugin';
import { type MakeTurnProducer } from '@dxos/assistant';
import * as AgentPlugin from '@dxos/plugin-agent/AgentPlugin';
import * as AnimatorPlugin from '@dxos/plugin-animator/AnimatorPlugin';
import * as ApifyPlugin from '@dxos/plugin-apify/ApifyPlugin';
import * as ApisGuruPlugin from '@dxos/plugin-apis-guru/ApisGuruPlugin';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as AutocuePlugin from '@dxos/plugin-autocue/AutocuePlugin';
import * as BitcoinPlugin from '@dxos/plugin-bitcoin/BitcoinPlugin';
import * as BloggerPlugin from '@dxos/plugin-blogger/BloggerPlugin';
import * as BlueskyPlugin from '@dxos/plugin-bluesky/BlueskyPlugin';
import * as BoardPlugin from '@dxos/plugin-board/BoardPlugin';
import * as BookmarksPlugin from '@dxos/plugin-bookmarks/BookmarksPlugin';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as BudgetPlugin from '@dxos/plugin-budget/BudgetPlugin';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as CanvasPlugin from '@dxos/plugin-canvas/CanvasPlugin';
import * as ChessComPlugin from '@dxos/plugin-chess-com/ChessComPlugin';
import * as ChessPlugin from '@dxos/plugin-chess/ChessPlugin';
import * as ClaudePlugin from '@dxos/plugin-claude/ClaudePlugin';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as CloudflareAiPlugin from '@dxos/plugin-cloudflare-ai/CloudflareAiPlugin';
import * as CloudflareOsPlugin from '@dxos/plugin-cloudflare-os/CloudflareOsPlugin';
import * as CloudflarePlugin from '@dxos/plugin-cloudflare/CloudflarePlugin';
import * as CodeGraphPlugin from '@dxos/plugin-code-graph/CodeGraphPlugin';
import * as CodePlugin from '@dxos/plugin-code/CodePlugin';
import * as CodingPlugin from '@dxos/plugin-coding/CodingPlugin';
import * as CommercePlugin from '@dxos/plugin-commerce/CommercePlugin';
import * as ConductorPlugin from '@dxos/plugin-conductor/ConductorPlugin';
import * as CrmPlugin from '@dxos/plugin-crm/CrmPlugin';
import * as CrxPlugin from '@dxos/plugin-crx/CrxPlugin';
import * as DebugPlugin from '@dxos/plugin-debug/DebugPlugin';
import * as DeepSeekPlugin from '@dxos/plugin-deepseek/DeepSeekPlugin';
import * as DevtoolsPlugin from '@dxos/plugin-devtools/DevtoolsPlugin';
import * as DiscordPlugin from '@dxos/plugin-discord/DiscordPlugin';
import * as DoctorPlugin from '@dxos/plugin-doctor/DoctorPlugin';
import * as DocumentPlugin from '@dxos/plugin-document/DocumentPlugin';
import * as DuffelPlugin from '@dxos/plugin-duffel/DuffelPlugin';
import * as EdgarPlugin from '@dxos/plugin-edgar/EdgarPlugin';
import * as EthereumPlugin from '@dxos/plugin-ethereum/EthereumPlugin';
import * as ExcalidrawPlugin from '@dxos/plugin-excalidraw/ExcalidrawPlugin';
import * as ExplorerPlugin from '@dxos/plugin-explorer/ExplorerPlugin';
import * as FileSystemPlugin from '@dxos/plugin-file-system/FileSystemPlugin';
import * as FilePlugin from '@dxos/plugin-file/FilePlugin';
import * as FinancePlugin from '@dxos/plugin-finance/FinancePlugin';
import * as FreeqPlugin from '@dxos/plugin-freeq/FreeqPlugin';
import * as GamePlugin from '@dxos/plugin-game/GamePlugin';
import * as GitHubPlugin from '@dxos/plugin-github/GitHubPlugin';
import * as GooglePlugin from '@dxos/plugin-google/GooglePlugin';
import * as HandpanPlugin from '@dxos/plugin-handpan/HandpanPlugin';
import * as HeyGenPlugin from '@dxos/plugin-heygen/HeyGenPlugin';
import * as HiggsfieldPlugin from '@dxos/plugin-higgsfield/HiggsfieldPlugin';
import * as IbkrPlugin from '@dxos/plugin-ibkr/IbkrPlugin';
import * as IdeogramPlugin from '@dxos/plugin-ideogram/IdeogramPlugin';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as IrohBeaconPlugin from '@dxos/plugin-iroh-beacon/IrohBeaconPlugin';
import * as JmapPlugin from '@dxos/plugin-jmap/JmapPlugin';
import * as KanbanPlugin from '@dxos/plugin-kanban/KanbanPlugin';
import * as LaMetricPlugin from '@dxos/plugin-lametric/LaMetricPlugin';
import * as LibraryPlugin from '@dxos/plugin-library/LibraryPlugin';
import * as LighthousePlugin from '@dxos/plugin-lighthouse/LighthousePlugin';
import * as LinearPlugin from '@dxos/plugin-linear/LinearPlugin';
import * as LingoPlugin from '@dxos/plugin-lingo/LingoPlugin';
import * as MagazinePlugin from '@dxos/plugin-magazine/MagazinePlugin';
import * as MapSolidMapPlugin from '@dxos/plugin-map-solid/MapPlugin';
import * as MapPlugin from '@dxos/plugin-map/MapPlugin';
import * as MeetingRecorderPlugin from '@dxos/plugin-meeting-recorder/MeetingRecorderPlugin';
import * as MeetingPlugin from '@dxos/plugin-meeting/MeetingPlugin';
import * as MermaidPlugin from '@dxos/plugin-mermaid/MermaidPlugin';
import * as ModelContextProtocolPlugin from '@dxos/plugin-modelcontextprotocol/ModelContextProtocolPlugin';
import * as OpenAlexPlugin from '@dxos/plugin-openalex/OpenAlexPlugin';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as OsrmPlugin from '@dxos/plugin-osrm/OsrmPlugin';
import * as PaymentsPlugin from '@dxos/plugin-payments/PaymentsPlugin';
import * as PipelinePlugin from '@dxos/plugin-pipeline/PipelinePlugin';
import * as PresenterPlugin from '@dxos/plugin-presenter/PresenterPlugin';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as QaPlugin from '@dxos/plugin-qa/QaPlugin';
import * as RecorderPlugin from '@dxos/plugin-recorder/RecorderPlugin';
import * as ReviewPlugin from '@dxos/plugin-review/ReviewPlugin';
import * as S3Plugin from '@dxos/plugin-s3/S3Plugin';
import * as SamplePlugin from '@dxos/plugin-sample/SamplePlugin';
import * as SandboxPlugin from '@dxos/plugin-sandbox/SandboxPlugin';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as SequencerPlugin from '@dxos/plugin-sequencer/SequencerPlugin';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';
import * as SidekickPlugin from '@dxos/plugin-sidekick/SidekickPlugin';
import * as SlackPlugin from '@dxos/plugin-slack/SlackPlugin';
import * as StackPlugin from '@dxos/plugin-stack/StackPlugin';
import * as StePlugin from '@dxos/plugin-ste/StePlugin';
import * as StreamDeckPlugin from '@dxos/plugin-stream-deck/StreamDeckPlugin';
import * as StudioPlugin from '@dxos/plugin-studio/StudioPlugin';
import * as TablePlugin from '@dxos/plugin-table/TablePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as TerraPlugin from '@dxos/plugin-terra/TerraPlugin';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import * as TldrawPlugin from '@dxos/plugin-tldraw/TldrawPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import * as TrelloPlugin from '@dxos/plugin-trello/TrelloPlugin';
import * as TripPlugin from '@dxos/plugin-trip/TripPlugin';
import * as TypefullyPlugin from '@dxos/plugin-typefully/TypefullyPlugin';
import * as TypeSafePlugin from '@dxos/plugin-typesafe/TypeSafePlugin';
import * as UmlPlugin from '@dxos/plugin-uml/UmlPlugin';
import * as VideoPlugin from '@dxos/plugin-video/VideoPlugin';
import * as ViewportPlugin from '@dxos/plugin-viewport/ViewportPlugin';
import * as VoxelPlugin from '@dxos/plugin-voxel/VoxelPlugin';
import * as WnfsPlugin from '@dxos/plugin-wnfs/WnfsPlugin';
import * as YahooPlugin from '@dxos/plugin-yahoo/YahooPlugin';
import * as ZenPlugin from '@dxos/plugin-zen/ZenPlugin';
import { isTruthy } from '@dxos/util';

import { type PluginConfig, getCorePlugins } from './plugin-defs.core.tsx';
import * as PipelineSupportPlugin from './plugins/PipelineSupportPlugin.ts';
import * as ServiceDiscoveryDemoPlugin from './plugins/ServiceDiscoveryDemoPlugin.ts';
import { type ScriptedScene } from './util/index.ts';

export type { PluginConfig, State } from './plugin-defs.core.tsx';

/**
 * Plugin keys enabled by default for new users, per environment (dev/preview/local).
 *
 * New keys go in the `isDev` block, or in `isDev || isPreview` to reach preview too, and only for
 * plugins that hit no permission-gated API on activation: a `fetch` or `WebSocket` to localhost
 * raises Chrome's local network prompt at boot.
 *
 * NOTE: Keep alphabetically sorted.
 */
export const getDefaults = ({ isDev, isLocal, isMobile, isPreview, scriptedModel }: PluginConfig): string[] =>
  [
    // The mocked service-discovery scene: its mock services and the budget its demo sets.
    scriptedModel === 'service-discovery' && [
      ServiceDiscoveryDemoPlugin.meta.profile.key,
      BudgetPlugin.meta.profile.key,
    ],

    // Default
    AssistantPlugin.meta.profile.key,
    ReviewPlugin.meta.profile.key,
    FilePlugin.meta.profile.key,
    InboxPlugin.meta.profile.key,
    // Mail providers for the Inbox: a mailbox is inert without one, so they default on with it.
    GooglePlugin.meta.profile.key,
    JmapPlugin.meta.profile.key,
    KanbanPlugin.meta.profile.key,
    DocumentPlugin.meta.profile.key,
    ProjectsPlugin.meta.profile.key,
    TasksPlugin.meta.profile.key,
    SheetPlugin.meta.profile.key,
    IllustratorPlugin.meta.profile.key,
    // The illustrator's canvas variant; activation makes no network call.
    CanvasPlugin.meta.profile.key,
    TldrawPlugin.meta.profile.key,
    ExcalidrawPlugin.meta.profile.key,
    PresenterPlugin.meta.profile.key,
    TablePlugin.meta.profile.key,
    ThreadPlugin.meta.profile.key,

    // Local
    isLocal && SamplePlugin.meta.profile.key,

    // Transcription. On by default everywhere: the chat prompt picks the microphone up on its own —
    // it reads the plugin's capabilities optionally, so enabling it changes no other surface. Still
    // listed under labs below; the dedupe at the end collapses the two entries.
    TranscriptionPlugin.meta.profile.key,

    // A dev server hosts the dev shell, whose tools work in the folders this plugin gives chats.
    import.meta.env.DEV && CodingPlugin.meta.profile.key,

    // Dev and preview defaults.
    (isDev || isPreview) && [
      BrainPlugin.meta.profile.key,
      CallsPlugin.meta.profile.key,
      MeetingPlugin.meta.profile.key,
    ],

    // Dev-only defaults (`isDev`: the `dev` environment or local `DX_DEV=true` — not preview, not a
    // plain `serve`). Sidekick is also gated on `isDev` for availability, not just defaults (below).
    isDev && [
      AutocuePlugin.meta.profile.key,
      BloggerPlugin.meta.profile.key,
      BookmarksPlugin.meta.profile.key,
      CloudflareOsPlugin.meta.profile.key,
      CodePlugin.meta.profile.key,
      CodeGraphPlugin.meta.profile.key,
      CommercePlugin.meta.profile.key,
      CrmPlugin.meta.profile.key,
      DebugPlugin.meta.profile.key,
      DeepSeekPlugin.meta.profile.key,
      DevtoolsPlugin.meta.profile.key,
      DuffelPlugin.meta.profile.key,
      GamePlugin.meta.profile.key,
      HandpanPlugin.meta.profile.key,
      HeyGenPlugin.meta.profile.key,
      HiggsfieldPlugin.meta.profile.key,
      IdeogramPlugin.meta.profile.key,
      AgentPlugin.meta.profile.key,
      IrohBeaconPlugin.meta.profile.key,
      LaMetricPlugin.meta.profile.key,
      OpenAlexPlugin.meta.profile.key,
      OrmPlugin.meta.profile.key,
      TypeSafePlugin.meta.profile.key,
      LibraryPlugin.meta.profile.key,
      LingoPlugin.meta.profile.key,
      MagazinePlugin.meta.profile.key,
      MeetingRecorderPlugin.meta.profile.key,
      OsrmPlugin.meta.profile.key,
      PaymentsPlugin.meta.profile.key,
      PipelinePlugin.meta.profile.key,
      QaPlugin.meta.profile.key,
      S3Plugin.meta.profile.key,
      SandboxPlugin.meta.profile.key,
      SequencerPlugin.meta.profile.key,
      SidekickPlugin.meta.profile.key,
      StePlugin.meta.profile.key,
      StudioPlugin.meta.profile.key,
      TranscriptionPlugin.meta.profile.key,
      TypefullyPlugin.meta.profile.key,
      UmlPlugin.meta.profile.key,
      VideoPlugin.meta.profile.key,
      ViewportPlugin.meta.profile.key,
      ZenPlugin.meta.profile.key,
    ],
  ]
    .filter(isTruthy)
    .flat()
    // Deduped: a mobile labs build lists transcription in both sets.
    .filter((key, index, keys) => keys.indexOf(key) === index);

// Loaded on first use so the code-mode sandbox stays out of the main chunk for users who never opt in.
// The model's code runs in a Web Worker on its own ECHO client, never in the page: a chunk that fails
// to load or a missing client degrades to the standard producer, not to in-page evaluation.
const codeModeTurnProducer =
  (capabilities: CapabilityManager.CapabilityManager): MakeTurnProducer =>
  (options) => {
    const standard = (reason: unknown) =>
      Effect.logWarning('code mode unavailable; using the standard turn producer', reason).pipe(
        // Already loaded by the agent service that calls this, so the import resolves from cache.
        Effect.andThen(Effect.promise(() => import('@dxos/assistant'))),
        Effect.flatMap(({ makeAiSessionTurnProducer }) => makeAiSessionTurnProducer(options)),
      );
    return Effect.tryPromise(() => import('@dxos/agent-code-mode')).pipe(
      Effect.matchEffect({
        onFailure: standard,
        onSuccess: ({ WorkerSandbox, WorkerSandboxBrowser, makeCodeModeTurnProducer }) => {
          const [client] = capabilities.getAll(ClientCapabilities.Client);
          if (client === undefined) {
            return standard('no client to connect the sandbox worker to');
          }
          const sandbox = WorkerSandbox.make({
            // Read per evaluation: the client's rpc surface is replaced on reconnect.
            echo: () => WorkerSandbox.echoServices(client.services.rpc),
            spawn: WorkerSandboxBrowser.spawn(
              () => new Worker(new URL('./workers/code-mode-worker.ts', import.meta.url), { type: 'module' }),
            ),
          });
          return makeCodeModeTurnProducer({ sandbox })(options);
        },
      }),
    );
  };

const codeModeRequest = () =>
  import('@dxos/agent-code-mode').then(({ EvalTool, INLINE_INSTRUCTIONS_BUDGET }) => ({
    tools: [EvalTool],
    instructionsBudget: INLINE_INSTRUCTIONS_BUDGET,
  }));

/** What every scripted scene's module exports. */
type ScriptModule = { readonly makeScriptedModel: () => Effect.Effect<Layer.Layer<LanguageModel.LanguageModel>> };

// Loaded on first model resolution: each script and what it names stay out of the boot graph, which
// `check-boot-budget` gates.
const scriptedAiServiceMiddleware =
  (scene: ScriptedScene) =>
  (upstream: AiService.Service): AiService.Service => ({
    ...upstream,
    languageModel: () =>
      Layer.unwrap(
        Effect.promise((): Promise<ScriptModule> =>
          scene === 'service-discovery'
            ? import('./demo/service-discovery/model.ts')
            : import('./util/scripted-model.ts'),
        ).pipe(Effect.flatMap(({ makeScriptedModel }) => makeScriptedModel())),
      ),
  });

/** The assistant's options for a scene: the perf script calls no `eval`, the service-discovery one only `eval`. */
const assistantOptions = (scene: ScriptedScene | undefined): Parameters<typeof AssistantPlugin.make>[0] => {
  switch (scene) {
    case undefined:
      return { codeModeTurnProducer, codeModeRequest };
    case 'perf':
      return { aiServiceMiddleware: scriptedAiServiceMiddleware(scene) };
    case 'service-discovery':
      return { aiServiceMiddleware: scriptedAiServiceMiddleware(scene), codeModeTurnProducer, codeModeRequest };
  }
};

/**
 * Full Composer plugin registry (preview and dev): shared core infrastructure plus every content
 * plugin. `plugin-defs.production.tsx` is the curated set `composer.space` ships.
 *
 * NOTE: Keep alphabetically sorted.
 */
export const getPlugins = (config: PluginConfig): Plugin.Plugin[] => {
  const { logStore, isDev, isLocal, isPreview, isTauri, isPopover, isMobile } = config;
  return [
    ...getCorePlugins(config),
    AssistantPlugin.make(assistantOptions(config.scriptedModel)),
    // Not in the mocked scene: a real registry on the same host would answer its scripted keys and bill.
    config.scriptedModel !== 'service-discovery' && ApifyPlugin.make(),
    ApisGuruPlugin.make(),
    AutocuePlugin.make(),
    BoardPlugin.make(),
    BookmarksPlugin.make(),
    BudgetPlugin.make(),
    CallsPlugin.make(),
    CanvasPlugin.make(),
    ChessPlugin.make(),
    ChessComPlugin.make(),
    ClaudePlugin.make(),
    CloudflarePlugin.make(),
    // Not in the mocked scene: its video models are cheaper than the mock, so a price filter would pick one and bill.
    config.scriptedModel !== 'service-discovery' && CloudflareAiPlugin.make(),
    CloudflareOsPlugin.make(),
    CodePlugin.make(),
    CodingPlugin.make(),
    // Reads code-index through a `vite dev` route (see its vite plugin below in vite.config.ts); inert in a build.
    CodeGraphPlugin.make(),
    CommercePlugin.make(),
    ConductorPlugin.make(),
    CrmPlugin.make(),
    !isTauri && CrxPlugin.make(),
    DebugPlugin.make({ logStore }),
    DeepSeekPlugin.make(),
    DevtoolsPlugin.make(),
    DiscordPlugin.make(),
    DoctorPlugin.make(),
    ExcalidrawPlugin.make(),
    ExplorerPlugin.make(),
    GamePlugin.make(),
    GooglePlugin.make(),
    IllustratorPlugin.make(),
    InboxPlugin.make(),
    JmapPlugin.make(),
    KanbanPlugin.make(),
    LibraryPlugin.make(),
    // Not in the defaults: it talks to a lighthouse server on localhost, which raises the local network prompt.
    LighthousePlugin.make(),
    MagazinePlugin.make(),
    MapPlugin.make(),
    isLocal && MapSolidMapPlugin.make(),
    DocumentPlugin.make(),
    MeetingPlugin.make({ defaultAutoTranscribe: isPreview, defaultLiveSummary: isPreview }),
    // Records meetings held in other apps; detection and system audio need the desktop host.
    MeetingRecorderPlugin.make(),
    MermaidPlugin.make(),
    ModelContextProtocolPlugin.make(),
    // Desktop-only, and not core: the native file picker is a full-catalog capability, unlike
    // plugin-native's host integration.
    isTauri && !isMobile && !isPopover && FileSystemPlugin.make(),
    PaymentsPlugin.make(),
    PipelinePlugin.make(),
    // Not in a production build: the support stages are an unpublished package, served to scripts as a module.
    (isDev || isLocal) && PipelineSupportPlugin.make(),
    // Never in a normal run: its mock registries would answer a real user's searches.
    config.scriptedModel === 'service-discovery' && ServiceDiscoveryDemoPlugin.make(),
    PresenterPlugin.make(),
    QaPlugin.make(),
    // Records a presentation's voice-over; it asks for the microphone only when Record is pressed.
    RecorderPlugin.make(),
    ProjectsPlugin.make(),
    ReviewPlugin.make(),
    isLocal && SamplePlugin.make(),
    SandboxPlugin.make(),
    ScriptPlugin.make(),
    isDev && SidekickPlugin.make(),
    SheetPlugin.make(),
    StackPlugin.make(),
    StePlugin.make(),
    TablePlugin.make(),
    TypeSafePlugin.make(),
    TasksPlugin.make(),
    ThreadPlugin.make(),
    TldrawPlugin.make(),
    TranscriptionPlugin.make(),
    UmlPlugin.make(),
    ...experimental,
  ]
    .filter(isTruthy)
    .flat();
};

/**
 * Experimental plugins.
 *
 * NOTE: Keep alphabetically sorted.
 */
// TODO(wittjosiah): Consider factoring these out as standalone plugins published through the registry.
const experimental: Plugin.Plugin[] = [
  AnimatorPlugin.make(),
  BitcoinPlugin.make(),
  BloggerPlugin.make(),
  BlueskyPlugin.make(),
  BrainPlugin.make(),
  DuffelPlugin.make(),
  EdgarPlugin.make(),
  EthereumPlugin.make(),
  FilePlugin.make(),
  FinancePlugin.make(),
  FreeqPlugin.make(),
  GitHubPlugin.make(),
  HandpanPlugin.make(),
  HeyGenPlugin.make(),
  HiggsfieldPlugin.make(),
  IbkrPlugin.make(),
  IdeogramPlugin.make(),
  AgentPlugin.make(),
  IrohBeaconPlugin.make(),
  LaMetricPlugin.make(),
  OpenAlexPlugin.make(),
  OrmPlugin.make(),
  LinearPlugin.make(),
  LingoPlugin.make(),
  OsrmPlugin.make(),
  S3Plugin.make(),
  SequencerPlugin.make(),
  SlackPlugin.make(),
  StreamDeckPlugin.make(),
  StudioPlugin.make(),
  TerraPlugin.make(),
  TrelloPlugin.make(),
  TripPlugin.make(),
  TypefullyPlugin.make(),
  VideoPlugin.make(),
  ViewportPlugin.make(),
  VoxelPlugin.make(),
  WnfsPlugin.make(),
  YahooPlugin.make(),
  ZenPlugin.make(),
];
