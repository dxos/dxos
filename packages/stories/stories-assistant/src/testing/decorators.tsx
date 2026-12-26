//
// Copyright 2025 DXOS.org
//

//
// Assistant-domain story harness, layered on `StoryHarness.decorators` from `@dxos/storybook-testing`
// (which owns the generic substrate: theme/layout, the plugin manager, client init/seeding/snapshot
// import, and the runtime-layout atom). This wrapper adds what is assistant-specific: the assistant
// plugin stack, chat/agent creation, skill binding, and the scripted (offline) model.
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { type ReactNode, useEffect, useState } from 'react';

import { ScriptedLanguageModel, ScriptedScene, SERVICES_CONFIG } from '@dxos/ai/testing';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { AiContext } from '@dxos/assistant';
import * as AgentOperationHandlerSet from '@dxos/assistant-toolkit/AgentOperationHandlerSet';
import * as AgentSkill from '@dxos/assistant-toolkit/AgentSkill';
import * as DelegationSkill from '@dxos/assistant-toolkit/DelegationSkill';
import * as DelegationStrategy from '@dxos/assistant-toolkit/DelegationStrategy';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import * as AgentSetup from '@dxos/assistant/AgentSetup';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Project from '@dxos/compute/Project';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import { ExampleHandlers } from '@dxos/compute/testing';
import * as Trigger from '@dxos/compute/Trigger';
import { Collection, Database, Filter, Obj, Ref } from '@dxos/echo';
import { makeRegistry } from '@dxos/echo-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { DXN } from '@dxos/keys';
import { AccessToken } from '@dxos/link';
import type * as Assistant from '@dxos/plugin-assistant/Assistant';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import { translations as assistantTranslations } from '@dxos/plugin-assistant/translations';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownOperationHandlerSet from '@dxos/plugin-document/MarkdownOperationHandlerSet';
import * as MarkdownSkill from '@dxos/plugin-document/MarkdownSkill';
import { DocumentPlugin } from '@dxos/plugin-document/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { Config } from '@dxos/react-client';
import { useQuery, useRegistry, useSpaces } from '@dxos/react-client/echo';
import { translations as debugTranslations } from '@dxos/react-ui-debug/translations';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { Text } from '@dxos/schema';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Outline, Task, TaskSet } from '@dxos/types';
import { Merge, isNonNullable } from '@dxos/util';

import { moduleSurfaces } from '../modules/index.ts';
import { CalculatorHandlers, CalculatorSkill } from './calculator.ts';
import { codeModeTurnProducer } from './code-mode.ts';

/** Shared CSF parameters for the assistant story groups (fullscreen canvas + plugin translations). */
export const storyParameters = {
  layout: 'fullscreen',
  translations: [...assistantTranslations, ...debugTranslations],
};

// TODO(burdon): Factor out.
export const config = {
  remote: new Config({
    runtime: {
      services: SERVICES_CONFIG.REMOTE,
    },
  }),
  persistent: new Config({
    runtime: {
      client: {
        storage: {
          persistent: true,
        },
      },
      services: SERVICES_CONFIG.REMOTE,
    },
  }),
  local: new Config({
    runtime: {
      services: SERVICES_CONFIG.LOCAL,
    },
  }),
  /**
   * Persistent OPFS storage with no EDGE: the client gates every EDGE layer on an edge URL, so
   * leaving it out keeps replication, signaling and agents off and a perf run measures only the
   * local stack. Only for scripted stories, since the AI service it names is never reached.
   */
  offlinePersistent: new Config({
    runtime: {
      client: {
        storage: {
          persistent: true,
        },
        edgeFeatures: {
          feedReplicator: false,
          subductionReplicator: false,
          signaling: false,
          agents: false,
        },
      },
      services: {
        ai: SERVICES_CONFIG.REMOTE.ai,
      },
    },
  }),
};

export type DecoratorsProps = Merge<
  {
    /** Skill-definition keys to clone into the space and bind into the latest chat's context. */
    skills?: string[];
    /**
     * Replace the AI service with a scripted (offline, deterministic) model — see
     * `ScriptedLanguageModel`. Makes the full-stack story runnable without a network AI service,
     * e.g. from a `play` function in CI; routed scripts can drive cooperating sessions
     * (supervisor + sub-agents).
     */
    scripted?: ScriptedLanguageModel.Script;
    /**
     * Serve each script as a model of its own (see `ScriptedLanguageModel.resolver`), offered in the chat's model picker
     * beside the real models; the chat starts on `select`. Unlike `scripted`, every other model still resolves as usual.
     */
    scriptedModels?: { scenes: Readonly<Record<string, ScriptedScene.Scene>>; select?: string };
    /**
     * Assistant settings the story starts with (e.g. parallel threads), applied before the chat renders. A story that
     * names none starts from the defaults, whatever an earlier story set.
     */
    assistantSettings?: StorySettings;
    /**
     * Run the chat's turns in code mode, as Composer's code-mode setting does: the model writes programs against the
     * workspace, which run in a worker sandbox off the page.
     */
    codeMode?: boolean;
  },
  Omit<StoryHarness.Options, 'Wrapper' | 'setupEvents'>,
  Pick<StoryPluginOptions, 'onChatCreated' | 'createAgent' | 'onReady'>
>;

/**
 * Decorator body that binds story-declared skill keys into the latest chat's context. Rendered by
 * the shared harness inside the plugin-manager context (via the `Wrapper` prop), so its capability
 * hooks always resolve.
 */
const SkillBinder = ({ skills = [], children }: { skills?: string[]; children: ReactNode }) => {
  const atomRegistry = Hooks.useCapability(Capabilities.AtomRegistry);
  const skillDefinitions = Hooks.useCapabilities(AppCapabilities.SkillDefinition);
  const [space] = useSpaces();
  // Reactive: the chat is created asynchronously (module.setup on SpacesAvailable), and skill
  // definitions may all be contributed before this mounts — a one-shot query that finds no chat
  // would never re-run, leaving the chat without its story-declared skills.
  const chats = useQuery(space?.db, Filter.type(Agent.Session));

  UiHooks.useAsyncEffect(async () => {
    if (!space) {
      return;
    }
    const chat = chats.at(-1);
    if (!chat) {
      return;
    }

    const feed = await chat.feed.load();
    const runtime = await EffectEx.runAndForwardErrors(
      Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db))),
    );
    const binder = new AiContext.Binder({ feed, runtime, registry: atomRegistry });
    await binder.use(async (binder) => {
      // The effect re-runs whenever the chat query or the skill definitions change, and each run would
      // otherwise clone (and bind) a fresh copy under a new URI — the duplicate skills ListSkills reported.
      const bound = new Set(binder.getSkills().map((skill) => Obj.getMeta(skill).key));
      const missing = skills.filter((key) => !bound.has(key));
      if (missing.length === 0) {
        return;
      }

      const registry = makeRegistry({ initial: skillDefinitions.map((def) => def.make()) });
      const skillObjects = missing
        .map((key) => {
          const skill = registry
            .query(Filter.type(Skill.Skill))
            .runSync()
            .find((candidate) => Obj.getMeta(candidate).key === key);
          return skill ? space.db.add(Obj.clone(skill)) : undefined;
        })
        .filter(isNonNullable);
      await binder.bind({ skills: skillObjects.map((skill) => Ref.make(skill)) });
    });
  }, [space, chats, skills, skillDefinitions]);

  return <>{children}</>;
};

/** The settings a story decides, each of which changes how its agent runs. */
type StorySettings = Pick<
  Assistant.Settings,
  'parallelThreads' | 'parallelThreadLimit' | 'parallelThreadAgents' | 'codeMode' | 'steps' | 'supervisor'
>;

/**
 * The settings without the ones a story decides. The store outlives a story (it is persisted, and every story shares
 * the origin), so a setting one story turned on would otherwise run the next story's agent too.
 */
const withoutStorySettings = ({
  parallelThreads: _threads,
  parallelThreadLimit: _limit,
  parallelThreadAgents: _agents,
  codeMode: _codeMode,
  steps: _steps,
  supervisor: _supervisor,
  ...rest
}: Assistant.Settings): Omit<Assistant.Settings, keyof StorySettings> => rest;

// Stable, since the applier re-applies whenever its settings change identity.
const NO_STORY_SETTINGS: StorySettings = {};

/** The operation every chat's system prompt runs (the skill manager's). */
const QUERY_SKILLS_URI = 'dxn:org.dxos.operation.assistantToolkit.querySkills';

/** A default chat skill, registered with the others in one batch once plugin-assistant's skill definitions activate. */
const ASSISTANT_SKILL_URI = Skill.registryURI(AssistantSkill.key);

/** What an agent's first turn resolves from the registry. */
const REQUIRED_URIS = [QUERY_SKILLS_URI, ASSISTANT_SKILL_URI];

/** Longest wait for {@link REQUIRED_URIS}; past it the story renders anyway and shows whatever error follows. */
const REGISTRY_TIMEOUT = 30_000;

/**
 * Renders its children once what an agent's first turn needs is registered. A prompt sent earlier fails its turn with
 * `FunctionNotFound`, or starts without the default skills, which then arrive mid-turn as a "Skills enabled" message
 * that a scripted model takes for the request.
 */
const OperationsReady = ({ children }: { children: ReactNode }) => {
  const registry = useRegistry();
  const registered = () => REQUIRED_URIS.every((uri) => registry.getByURI(uri) !== undefined);
  const [ready, setReady] = useState(registered);
  useEffect(() => {
    if (ready) {
      return;
    }
    const finish = () => setReady(true);
    const timer = setTimeout(finish, REGISTRY_TIMEOUT);
    const check = () => {
      if (registered()) {
        finish();
      }
    };
    const unsubscribe = registry.changed.on(check);
    // An entry can register between the first render's check and this subscription, which no event reports.
    check();
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [registry, ready]);
  return ready ? <>{children}</> : null;
};

/**
 * Sets the story's assistant settings, over the defaults, before rendering its children, so an agent spawned by the
 * first prompt already reads them; and puts the defaults back when the story goes, for stories outside this harness.
 */
const SettingsApplier = ({ settings, children }: { settings: StorySettings; children: ReactNode }) => {
  const atomRegistry = Hooks.useCapability(Capabilities.AtomRegistry);
  const atom = Hooks.useCapability(AssistantCapabilities.Settings);
  const [applied, setApplied] = useState(false);
  useEffect(() => {
    atomRegistry.set(atom, { ...withoutStorySettings(atomRegistry.get(atom)), ...settings });
    setApplied(true);
    return () => atomRegistry.set(atom, withoutStorySettings(atomRegistry.get(atom)));
  }, [atomRegistry, atom, settings]);
  return applied ? <>{children}</> : null;
};

/** Maps the assistant-domain props onto the shared harness props. */
const toStoryDecoratorsProps = ({
  config: configProp = config.remote,
  skills,
  scripted,
  scriptedModels,
  createAgent,
  types = [],
  plugins = [],
  onChatCreated,
  onReady,
  assistantSettings,
  codeMode,
  ...props
}: DecoratorsProps): StoryHarness.Options => {
  // Built once per harness boot, since the applier re-applies whenever its settings change identity.
  const settings = codeMode ? { ...assistantSettings, codeMode: true } : (assistantSettings ?? NO_STORY_SETTINGS);
  return {
    ...props,
    config: configProp,
    types: [
      AccessToken.AccessToken,
      Agent.Session,
      Collection.Collection,
      Outline.Outline,
      Task.Task,
      TaskSet.TaskSet,
      Text.Text,
      Skill.Skill,
      Operation.PersistentOperation,
      Project.Project,
      Markdown.Document,
      Instructions.Instructions,
      Trigger.Trigger,
      ...types,
    ],
    plugins: [
      // Registers the document card surface. Without it a seeded `Markdown.Document` has no card of
      // its own and falls through to `plugin-preview`'s JSON dump, which is the last-resort surface.
      DocumentPlugin.make(),
      PreviewPlugin.make(),
      RoutinePlugin.make(),
      AssistantPlugin.make(
        scripted
          ? { aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(scripted) }
          : codeMode
            ? { codeModeTurnProducer }
            : {},
      ),
      TranscriptionPlugin.make(),
      StoryPlugin({
        onChatCreated: scriptedModels?.select ? onScriptedChat(scriptedModels.select, onChatCreated) : onChatCreated,
        createAgent,
        onReady,
      }),
      ...(scriptedModels ? [ScriptedModelPlugin({ scenes: scriptedModels.scenes })] : []),
      ...plugins,
    ],
    Wrapper: ({ children }) => (
      <SettingsApplier settings={settings}>
        <OperationsReady>
          {skills?.length ? <SkillBinder skills={skills}>{children}</SkillBinder> : children}
        </OperationsReady>
      </SettingsApplier>
    ),
  };
};

/**
 * Create storybook decorators for the assistant story groups: the shared harness plus the
 * assistant plugin stack, chat/agent creation, and skill binding. The function form gives seeding
 * code (e.g. `onInit`) access to the story's `args`.
 */
export const createDecorators = <Args = any,>(
  input: DecoratorsProps | ((context: { args: Args }) => DecoratorsProps),
) =>
  StoryHarness.decorators<Args>(
    typeof input === 'function' ? (context) => toStoryDecoratorsProps(input(context)) : toStoryDecoratorsProps(input),
  );

type CreateAgentOptions = {
  name?: string;
  instructions?: string;

  /**
   * Name of a project to parent the agent to. Delegation files tasks into the project's task set —
   * a conversation with no project above it has nowhere durable to promote to, so a story that
   * delegates has to supply one.
   */
  project?: string;
};

type StoryPluginOptions = {
  /**
   * If set, the story creates an Agent (with its own Chat) instead of a standalone Chat.
   * Accepts `true` for defaults, or an options object for name/instructions.
   */
  createAgent?: boolean | CreateAgentOptions;

  onChatCreated?: (props: { db: Database.Database; chat: Agent.Session; binder: AiContext.Binder }) => Promise<void>;

  /**
   * Runs once the space is available and operations can be invoked — for seeding that goes through
   * plugin operations (creating an agent, its chats) rather than writing objects directly.
   */
  onReady?: (props: { db: Database.Database; invoker: Capabilities.OperationInvoker }) => Promise<void>;
};

/** Starts the chat on the scripted model, then runs the story's own hook. */
const onScriptedChat =
  (name: string, next: StoryPluginOptions['onChatCreated']): NonNullable<StoryPluginOptions['onChatCreated']> =>
  async (props) => {
    Obj.update(props.chat, (chat) => {
      chat.session = { ...chat.session, model: ScriptedLanguageModel.modelId(name) };
    });
    await next?.(props);
  };

/** Serves scripts as models of their own, beside the models the assistant resolves, and offers them in the picker. */
const ScriptedModelPlugin = Plugin.define<{ scenes: Readonly<Record<string, ScriptedScene.Scene>> }>(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.scriptedModel'), name: 'Scripted model' }),
).pipe(
  Plugin.addModule(({ scenes }) => ({
    id: 'com.example.plugin.scriptedModel.module.resolver',
    // Startup: the AI service reads every resolver once, when its layer is first built.
    activatesOn: ActivationEvents.Startup,
    provides: [AppCapabilities.AiModelResolver, AssistantCapabilities.ModelPreset],
    activate: () =>
      Effect.succeed([
        Capability.contribute(
          AppCapabilities.AiModelResolver,
          ScriptedLanguageModel.resolver(
            Object.fromEntries(Object.entries(scenes).map(([name, scene]) => [name, ScriptedScene.play(scene)])),
          ),
        ),
        ...Object.keys(scenes).map((name) =>
          Capability.contribute(AssistantCapabilities.ModelPreset, {
            model: ScriptedLanguageModel.modelId(name),
            provider: ScriptedLanguageModel.provider.id,
            label: `Scripted · ${name}`,
          }),
        ),
      ]),
  })),
  Plugin.make,
);

/** Marks the chat this harness creates, so a reload finds it among any chats a story seeded. */
const HARNESS_CHAT_KEY = { source: 'com.example.plugin.testing', id: 'chat' };

const StoryPlugin = Plugin.define<StoryPluginOptions>(
  Plugin.makeMeta({
    key: DXN.make('com.example.plugin.testing'),
    name: 'Testing',
  }),
).pipe(
  Plugin.addModule({
    id: 'com.example.plugin.testing.module.surfaces',
    provides: [Capabilities.ReactSurface],
    activate: () => Effect.succeed([Capability.contribute(Capabilities.ReactSurface, moduleSurfaces)]),
  }),
  Plugin.addModule({
    id: 'com.example.plugin.testing.module.testing',
    // Startup, not the implicit Idle: `AgentServiceSpec` reads `AgentDelegationStrategy` through
    // `Capability.getAll` once, when its layer materializes, so the contribution has to be in place
    // before anything can build that layer rather than merely before the story asserts.
    activatesOn: ActivationEvents.Startup,
    provides: [
      AppCapabilities.SkillDefinition,
      Capabilities.OperationHandler,
      RoutineCapabilities.AgentDelegationStrategy,
    ],
    activate: () =>
      Effect.succeed([
        // TODO(burdon): Clean up.
        Capability.contributeAll(AppCapabilities.SkillDefinition, [
          MarkdownSkill,
          PlanningSkill,
          DelegationSkill,
          CalculatorSkill,
        ]),
        // Supervisor behaviour, so a delegating story spawns its sub-agent. The app's copy rides
        // plugin-assistant's `AssistantStart`-gated skill-definition module, which loses the race
        // against `AgentService`'s layer — that layer reads this capability once, at build time.
        Capability.contribute(RoutineCapabilities.AgentDelegationStrategy, DelegationStrategy.make()),
        Capability.contributeAll(Capabilities.OperationHandler, [
          MarkdownOperationHandlerSet.handlers,
          PlanningSkill.Handlers,
          DelegationSkill.Handlers,
          AgentOperationHandlerSet.handlers,
          ExampleHandlers,
          CalculatorHandlers,
        ]),
      ]),
  }),
  Plugin.addModule(({ createAgent, onChatCreated, onReady }) => ({
    id: 'com.example.plugin.testing.module.setup',
    // Runtime event: the space isn't available until the client observes it.
    activatesOn: ClientEvents.SpacesAvailable,
    requires: [Capabilities.OperationInvoker, ClientCapabilities.Client, Capabilities.AtomRegistry],
    activate: Effect.fnUntraced(function* () {
      const invoker = yield* Capabilities.OperationInvoker;
      const { invoke } = invoker;
      const client = yield* ClientCapabilities.Client;
      const space = yield* StoryHarness.resolveSpace(client);

      // Ensure workspace is set. NOTE: the active workspace that surfaces read via
      // `useActiveSpace()` is set from the React tree in `ModuleContainer` (the plugin-module
      // activation context resolves a different AtomRegistry than the UI).
      yield* invoke(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(space.id) });

      if (onReady) {
        yield* Effect.tryPromise(() => onReady({ db: space.db, invoker }));
        return;
      }

      // Create agent.
      if (createAgent) {
        const agentOptions = typeof createAgent === 'object' ? createAgent : {};
        const agent = yield* AgentSetup.makeInitialized(
          {
            name: agentOptions.name ?? 'Default',
            instructions: agentOptions.instructions ?? '',
          },
          AgentSkill.make(),
        ).pipe(
          Effect.provide(
            ServiceBroker.provide({ space: space.id }, Database.Service).pipe(
              Layer.provide(Capability.asLayer(Capabilities.ServiceBroker, ServiceBroker.ServiceBroker)),
            ),
          ),
        );
        if (agentOptions.project) {
          const project = space.db.add(Project.make({ name: agentOptions.project }));
          Obj.setParent(agent, project);
        }
        const chat = yield* Agent.loadSession(agent).pipe(Effect.provide(Database.layer(space.db)));
        invariant(chat, 'Agent chat not found.');
        // An agent's chat runs on EDGE unless told otherwise; the harness runs its agents in the story.
        Obj.update(chat, (chat) => {
          chat.remote = false;
        });
        yield* Effect.tryPromise(() => space.db.flush({ indexes: true }));

        if (onChatCreated) {
          const registry = yield* Capabilities.AtomRegistry;
          const feed = yield* Effect.promise(() => chat.feed.load());
          const runtime = yield* Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db)));
          const binder = new AiContext.Binder({ feed, runtime, registry });
          yield* Effect.tryPromise(() => binder.open());
          // Ensure the binder is released even if the callback fails, so subscriptions/state do not
          // leak into later story or test runs.
          yield* Effect.tryPromise(() => onChatCreated({ db: space.db, chat, binder })).pipe(
            Effect.ensuring(Effect.promise(() => binder.close())),
          );
        }
      } else {
        // A returning profile reopens the chat this harness seeded it with; creating one per load would
        // make every reload write a chat, its feed and its bindings. Matched by key rather than by any
        // chat, since a seeded space can hold earlier chats of its own.
        const [existing] = yield* Effect.promise(() =>
          space.db.query(Filter.foreignKeys(Agent.Session, [HARNESS_CHAT_KEY])).run(),
        );
        if (existing) {
          return;
        }

        // Create the initial chat via the canonical CreateChat operation (which binds the default
        // skills and the chat), then apply any story-specific context bindings. The story-side
        // `onChatCreated` must run here: the operation handler that creates the chat is owned by
        // the assistant plugin and has no hook for it.
        const { object: chat } = yield* invoke(AssistantOperation.CreateChat, {}, { spaceId: space.db.spaceId });
        Obj.update(chat, (chat) => {
          Obj.getMeta(chat).keys.push(HARNESS_CHAT_KEY);
        });
        // Added directly: this harness registers no plugin-space handlers, so `AddObject` has none.
        space.db.add(chat);
        if (onChatCreated) {
          const registry = yield* Capabilities.AtomRegistry;
          const feed = yield* Effect.promise(() => chat.feed.load());
          const runtime = yield* Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db)));
          const binder = new AiContext.Binder({ feed, runtime, registry });
          yield* Effect.tryPromise(() => binder.open());
          // Ensure the binder is released even if the callback fails, so subscriptions/state do not
          // leak into later story or test runs.
          yield* Effect.tryPromise(() => onChatCreated({ db: space.db, chat, binder })).pipe(
            Effect.ensuring(Effect.promise(() => binder.close())),
          );
        }
      }
    }),
  })),
  Plugin.addModule(() => ({
    id: 'com.example.plugin.testing.module.operationHandler',
    provides: [Capabilities.OperationHandler],
    activate: Effect.fnUntraced(function* () {
      // NOTE: Chat creation is owned by the assistant plugin's `CreateChat` handler; this module
      // only stubs the no-op operations the deck companion surfaces expect.
      return [
        Capability.contribute(
          Capabilities.OperationHandler,
          OperationHandlerSet.make(Operation.withHandler(LayoutOperation.UpdateCompanion, () => Effect.void)),
        ),
      ];
    }),
  })),
  Plugin.make,
);
