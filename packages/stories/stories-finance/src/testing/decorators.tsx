//
// Copyright 2025 DXOS.org
//

//
// A trimmed copy of the stories-assistant story harness (which that package does not export): the shared
// `StoryHarness` plus the assistant plugin stack, chat creation, skill binding and the scripted (offline) model.
//

import * as Effect from 'effect/Effect';
import React, { type ReactNode, useEffect, useState } from 'react';

import { ScriptedLanguageModel, SERVICES_CONFIG } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Role from '@dxos/app-framework/Role';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { AiContext } from '@dxos/assistant';
import * as AgentOperationHandlerSet from '@dxos/assistant-toolkit/AgentOperationHandlerSet';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import * as Trigger from '@dxos/compute/Trigger';
import { Collection, Database, Filter, Obj, Ref } from '@dxos/echo';
import { makeRegistry } from '@dxos/echo-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { AccessToken } from '@dxos/link';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import { translations as assistantTranslations } from '@dxos/plugin-assistant/translations';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { MarkdownPlugin } from '@dxos/plugin-markdown/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { Config } from '@dxos/react-client';
import { useQuery, useRegistry, useSpaces } from '@dxos/react-client/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { Text } from '@dxos/schema';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import * as StoryModules from '@dxos/storybook-testing/StoryModules';
import { isNonNullable } from '@dxos/util';

import { ChatModule } from './ChatModule.tsx';

/** Shared CSF parameters for the assistant stories (fullscreen canvas + plugin translations). */
export const storyParameters = {
  layout: 'fullscreen',
  translations: [...assistantTranslations],
};

/** Story panels with no composer plugin surface of their own: the harness chat, beside the generic diagnostics. */
export const StoryRole = {
  ...StoryModules.Role,
  Chat: Role.make<Record<string, unknown>>('org.dxos.storybook.role.chat'),
};

const moduleSurfaces: Surface.Definition[] = [
  ...StoryModules.surfaces,
  Surface.create({ id: 'role.chat', filter: Surface.makeFilter(StoryRole.Chat), component: ChatModule }),
];

/** Remote EDGE services, for the AI service a live story talks to. */
const remoteConfig = new Config({ runtime: { services: SERVICES_CONFIG.REMOTE } });

type StoryPluginOptions = {
  /** Runs once the story's chat exists, with a binder for adding objects to its context. */
  onChatCreated?: (props: { db: Database.Database; chat: Agent.Session; binder: AiContext.Binder }) => Promise<void>;
};

type DecoratorsProps = Omit<StoryHarness.Options, 'Wrapper' | 'setupEvents'> &
  StoryPluginOptions & {
    /** Skill-definition keys to clone into the space and bind into the chat's context. */
    skills?: string[];
    /** Replace the AI service with a scripted (offline, deterministic) model. */
    scripted?: ScriptedLanguageModel.Script;
  };

/** Binds the story-declared skill keys into the latest chat's context, once their definitions are contributed. */
const SkillBinder = ({ skills, children }: { skills: string[]; children: ReactNode }) => {
  const atomRegistry = Hooks.useCapability(Capabilities.AtomRegistry);
  const skillDefinitions = Hooks.useCapabilities(AppCapabilities.SkillDefinition);
  const [space] = useSpaces();
  // Reactive: the chat is created asynchronously, and a one-shot query that finds none would never bind its skills.
  const chats = useQuery(space?.db, Filter.type(Agent.Session));

  UiHooks.useAsyncEffect(async () => {
    const chat = chats.at(-1);
    if (!space || !chat) {
      return;
    }

    const feed = await chat.feed.load();
    const runtime = await EffectEx.runAndForwardErrors(
      Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db))),
    );
    const binder = new AiContext.Binder({ feed, runtime, registry: atomRegistry });
    await binder.use(async (binder) => {
      // Re-runs as the query and definitions change; binding a skill again would clone a duplicate.
      const bound = new Set(binder.getSkills().map((skill) => Obj.getMeta(skill).key));
      const missing = skills.filter((key) => !bound.has(key));
      if (missing.length === 0) {
        return;
      }

      const registry = makeRegistry({ initial: skillDefinitions.map((definition) => definition.make()) });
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

/** The operation every chat's system prompt runs, the last one to reach the registry as a story boots. */
const QUERY_SKILLS_URI = 'dxn:org.dxos.operation.assistantToolkit.querySkills';

/** Longest wait for {@link QUERY_SKILLS_URI}; past it the story renders anyway and shows whatever error follows. */
const REGISTRY_TIMEOUT = 30_000;

/** Renders its children once an agent's first turn can build its system prompt, so an early prompt is not lost. */
const OperationsReady = ({ children }: { children: ReactNode }) => {
  const registry = useRegistry();
  const [ready, setReady] = useState(() => registry.getByURI(QUERY_SKILLS_URI) !== undefined);
  useEffect(() => {
    if (ready) {
      return;
    }
    const finish = () => setReady(true);
    const timer = setTimeout(finish, REGISTRY_TIMEOUT);
    const check = () => {
      if (registry.getByURI(QUERY_SKILLS_URI) !== undefined) {
        finish();
      }
    };
    const unsubscribe = registry.changed.on(check);
    // The operation can register between the first render's check and this subscription, which no event reports.
    check();
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [registry, ready]);
  return ready ? <>{children}</> : null;
};

/** Marks the chat this harness creates, so a reload finds it rather than creating another. */
const HARNESS_CHAT_KEY = { source: 'com.example.plugin.testing', id: 'chat' };

const StoryPlugin = Plugin.define<StoryPluginOptions>(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.testing'), name: 'Testing' }),
).pipe(
  Plugin.addModule({
    id: 'com.example.plugin.testing.module.surfaces',
    provides: [Capabilities.ReactSurface],
    activate: () => Effect.succeed([Capability.contribute(Capabilities.ReactSurface, moduleSurfaces)]),
  }),
  Plugin.addModule({
    id: 'com.example.plugin.testing.module.handlers',
    provides: [Capabilities.OperationHandler],
    activate: () =>
      Effect.succeed([
        Capability.contributeAll(Capabilities.OperationHandler, [
          AgentOperationHandlerSet.handlers,
          // The deck companion surfaces dispatch this; the harness has no deck to update.
          OperationHandlerSet.make(Operation.withHandler(LayoutOperation.UpdateCompanion, () => Effect.void)),
        ]),
      ]),
  }),
  Plugin.addModule(({ onChatCreated }) => ({
    id: 'com.example.plugin.testing.module.setup',
    // Runtime event: the space isn't available until the client observes it.
    activatesOn: ClientEvents.SpacesAvailable,
    requires: [Capabilities.OperationInvoker, ClientCapabilities.Client, Capabilities.AtomRegistry],
    activate: Effect.fnUntraced(function* () {
      const { invoke } = yield* Capabilities.OperationInvoker;
      const client = yield* ClientCapabilities.Client;
      const space = yield* StoryHarness.resolveSpace(client);
      yield* invoke(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(space.id) });

      const [existing] = yield* Effect.promise(() =>
        space.db.query(Filter.foreignKeys(Agent.Session, [HARNESS_CHAT_KEY])).run(),
      );
      if (existing) {
        return;
      }

      // The canonical CreateChat operation binds the default skills; the story's own bindings follow.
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
        // Released even if the callback fails, so its subscriptions do not leak into later stories.
        yield* Effect.tryPromise(() => onChatCreated({ db: space.db, chat, binder })).pipe(
          Effect.ensuring(Effect.promise(() => binder.close())),
        );
      }
    }),
  })),
  Plugin.make,
);

const toStoryHarnessOptions = ({
  config = remoteConfig,
  skills,
  scripted,
  types = [],
  plugins = [],
  onChatCreated,
  ...props
}: DecoratorsProps): StoryHarness.Options => ({
  ...props,
  config,
  types: [
    AccessToken.AccessToken,
    Agent.Session,
    Collection.Collection,
    Text.Text,
    Skill.Skill,
    Operation.PersistentOperation,
    Instructions.Instructions,
    Trigger.Trigger,
    ...types,
  ],
  plugins: [
    MarkdownPlugin.make(),
    PreviewPlugin.make(),
    RoutinePlugin.make(),
    AssistantPlugin.make(
      scripted ? { aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(scripted) } : {},
    ),
    StoryPlugin({ onChatCreated }),
    ...plugins,
  ],
  Wrapper: ({ children }) => (
    <OperationsReady>
      {skills?.length ? <SkillBinder skills={skills}>{children}</SkillBinder> : children}
    </OperationsReady>
  ),
});

/**
 * Storybook decorators for an assistant story: the shared harness plus the assistant plugin stack, chat creation and
 * skill binding. The function form gives seeding code (e.g. `onInit`) the story's `args`.
 */
export const createDecorators = <Args = any,>(
  input: DecoratorsProps | ((context: { args: Args }) => DecoratorsProps),
) =>
  StoryHarness.decorators<Args>(
    typeof input === 'function' ? (context) => toStoryHarnessOptions(input(context)) : toStoryHarnessOptions(input),
  );
