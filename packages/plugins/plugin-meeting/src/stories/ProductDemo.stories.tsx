//
// Copyright 2026 DXOS.org
//

/**
 * The product demo: a call in Composer where the agent does the work that is asked for.
 *
 * The space is Alien Labs with a quarter of Stripe receipts in its inbox. Play runs a call between Astrid and Lucía:
 * each line is spoken and lands in the meeting's transcript, where the Annotate nouns routine links the people and
 * companies it names. When Astrid asks Kai for a sales report, Kai files a task in the Revenue review project, builds
 * a sheet from the receipts, closes the task with the sheet attached, and answers on the call with a link to it. A
 * second ask has Kai draft a follow-up email the same way.
 *
 * Kai's model is scripted (`product-demo/kai.ts`), so the story runs offline and the same way each time; the chat,
 * its tools and everything they write are real. Handing Kai what was said is the story's doing: in the app that is
 * the meeting agent, which runs on EDGE.
 */

import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { AiContext } from '@dxos/assistant';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as AttentionPlugin from '@dxos/plugin-attention/AttentionPlugin';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as CanvasPlugin from '@dxos/plugin-canvas/CanvasPlugin';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as CrmPlugin from '@dxos/plugin-crm/CrmPlugin';
import * as DeckPlugin from '@dxos/plugin-deck/DeckPlugin';
import * as GraphPlugin from '@dxos/plugin-graph/GraphPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as KanbanPlugin from '@dxos/plugin-kanban/KanbanPlugin';
import * as MarkdownPlugin from '@dxos/plugin-markdown/MarkdownPlugin';
import * as NavTreePlugin from '@dxos/plugin-navtree/NavTreePlugin';
import * as PreviewPlugin from '@dxos/plugin-preview/PreviewPlugin';
import * as ProjectSkill from '@dxos/plugin-projects/ProjectSkill';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as SettingsPlugin from '@dxos/plugin-settings/SettingsPlugin';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as TablePlugin from '@dxos/plugin-table/TablePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as ThemePlugin from '@dxos/plugin-theme/ThemePlugin';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { useClient } from '@dxos/react-client';
import { type Space } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import * as Button from '@dxos/react-ui/Button';
import { type ContentBlock, Message, Organization } from '@dxos/types';

import * as MeetingPlugin from '#meta';
import { Meeting } from '#types';

import { type World, findSheet, makeKai } from './product-demo/kai.ts';
import { AGENT_NAME, CALL, type Cue, MEETING_NAME, type Mention, SPEAKERS } from './product-demo/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';
import { speak } from './product-demo/speech.ts';

/** Kai's tools for the call, bound to the meeting's chat on top of the ones every chat has. */
const SKILLS = [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY];

/** A pause between lines, so the call does not sound read out. */
const BREATH = 450;

type Status = 'seeding' | 'ready' | 'playing' | 'done' | 'failed';

type Scene = { space: Space; meeting: Meeting.Meeting; feed: Feed.Feed };

const append = (space: Space, feed: Feed.Feed, messages: Message.Message[]) =>
  EffectEx.runAndForwardErrors(Feed.append(feed, messages).pipe(Effect.provide(Database.layer(space.db))));

/** A transcript line, with the story's own annotations for the objects it names (as the routine writes its own). */
const transcriptLine = (
  name: string,
  text: string,
  links: readonly { quote: string; object: Ref.Ref<Obj.Unknown> }[],
) => {
  const created = new Date().toISOString();
  const message = Message.make({
    sender: { name },
    created,
    blocks: [{ _tag: 'transcript', started: created, text }],
  });
  const blocks = links.flatMap(({ quote, object }): ContentBlock.Annotation[] => {
    const start = text.indexOf(quote);
    return start < 0
      ? []
      : [
          {
            _tag: 'annotation',
            message: Ref.make(message),
            block: 0,
            start,
            end: start + quote.length,
            quote,
            kind: 'proper-noun',
            reference: object,
          },
        ];
  });
  return blocks.length > 0
    ? [message, Message.make({ parentMessage: message.id, sender: { role: 'assistant', name: AGENT_NAME }, blocks })]
    : [message];
};

/**
 * Creates the demo space, opens its meeting, and plays the call: a floating control over the app, which is all the
 * story adds to Composer.
 */
const ProductDemo = ({ world, muted }: { world: World; muted: boolean }) => {
  const client = useClient();
  const identity = useIdentity();
  const { invokePromise } = Hooks.useOperationInvoker();
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const [status, setStatus] = useState<Status>('seeding');
  const [scene, setScene] = useState<Scene>();
  const [line, setLine] = useState('');
  // Guards against re-entry while the create is in flight across re-renders.
  const started = useRef(false);
  const abort = useRef<AbortController>(undefined);

  useEffect(() => {
    if (!identity || started.current) {
      return;
    }
    started.current = true;
    void (async () => {
      try {
        const created = await invokePromise(SpaceOperation.Create, { template: TEMPLATE_ID });
        const space = created.data && client.spaces.get(created.data.space.id);
        if (!space) {
          throw created.error ?? new Error('The demo space was not created.');
        }
        await space.waitUntilReady();
        const [meeting] = await space.db.query(Filter.type(Meeting.Meeting, { name: MEETING_NAME })).run();
        const transcript = await meeting.transcript.load();
        const feed = await transcript.feed.load();
        world.db = space.db;
        await invokePromise(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(space.id) });
        await invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(meeting)] });
        setScene({ space, meeting, feed });
        setStatus('ready');
      } catch (error) {
        log.error('product demo seeding failed', { error });
        setStatus('failed');
      }
    })();
  }, [client, identity, invokePromise, world]);

  /** Hands Kai a request in the meeting's own chat, and resolves when Kai's turn has settled. */
  const ask = useCallback(
    async ({ space, meeting }: Scene, prompt: string) => {
      const options = { spaceId: space.id };
      const ensured = await invokePromise(AssistantOperation.EnsureCompanionChat, { companionTo: meeting }, options);
      if (!ensured.data) {
        throw ensured.error ?? new Error('The meeting has no chat.');
      }
      const feed = await ensured.data.chat.feed.load();
      const runtime = await EffectEx.runAndForwardErrors(
        Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db))),
      );
      await new AiContext.Binder({ feed, runtime, registry }).use(async (binder) => {
        const bound = new Set(binder.getSkills().map((skill) => Obj.getMeta(skill).key));
        const missing = SKILLS.filter((key) => !bound.has(key));
        if (missing.length > 0) {
          await binder.bind({ skills: missing.map((key) => Ref.fromURI(Skill.registryURI(key))) });
        }
      });
      // The chat beside the meeting, so Kai's work is on screen while the call goes on.
      await invokePromise(LayoutOperation.UpdateCompanion, {
        subject: '~assistant-chat',
        anchor: GraphPath.getObjectPathFromObject(meeting),
      });
      const ran = await invokePromise(
        AssistantOperation.RunPromptInChat,
        { companionTo: meeting, prompt, wait: true },
        options,
      );
      if (ran.error) {
        throw ran.error;
      }
    },
    [invokePromise, registry],
  );

  const resolveMention = useCallback(
    async ({ space }: Scene, { quote, target }: Mention) => {
      if (target === 'sheet') {
        const sheet = findSheet(space.db);
        return sheet ? [{ quote, object: Ref.make<Obj.Unknown>(sheet) }] : [];
      }
      if (target === 'draft') {
        return world.draft ? [{ quote, object: Ref.fromURI(world.draft) }] : [];
      }
      const [organization] = await space.db
        .query(Filter.type(Organization.Organization, { name: target.organization }))
        .run();
      return organization ? [{ quote, object: Ref.make<Obj.Unknown>(organization) }] : [];
    },
    [world],
  );

  const handlePlay = useCallback(async () => {
    if (!scene) {
      return;
    }
    const { space, feed } = scene;
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    const jobs = new Map<string, Promise<void>>();
    setStatus('playing');
    try {
      for (const cue of CALL) {
        if (signal.aborted) {
          return;
        }
        await run(cue);
        await new Promise((resolve) => setTimeout(resolve, BREATH));
      }
      setLine('');
      setStatus('done');
    } catch (error) {
      log.error('product demo failed', { error });
      setStatus('failed');
    }

    async function run(cue: Cue) {
      switch (cue.kind) {
        case 'say': {
          setLine(`${SPEAKERS[cue.speaker]} is speaking`);
          await append(space, feed, transcriptLine(SPEAKERS[cue.speaker], cue.text, []));
          await speak(cue.speaker, cue.text, { muted, signal });
          break;
        }
        case 'ask': {
          // Not awaited: the call goes on while Kai works, and the matching reply waits for it.
          jobs.set(cue.job, ask(scene!, cue.prompt));
          break;
        }
        case 'reply': {
          setLine(`${AGENT_NAME} is working`);
          await jobs.get(cue.job);
          const links = (await Promise.all(cue.mentions.map((mention) => resolveMention(scene!, mention)))).flat();
          const sheet = cue.job === 'report' ? findSheet(space.db) : undefined;
          if (sheet) {
            await invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(sheet)] });
          }
          setLine(`${AGENT_NAME} is speaking`);
          await append(space, feed, transcriptLine(AGENT_NAME, cue.text, links));
          await speak('kai', cue.text, { muted, signal });
          break;
        }
      }
    }
  }, [scene, ask, resolveMention, invokePromise, muted]);

  useEffect(() => () => abort.current?.abort(), []);

  return (
    <div
      className='fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md border border-separator bg-base-surface px-3 py-2 shadow-lg'
      data-testid='product-demo.control'
      data-status={status}
    >
      <Button.Root
        variant='primary'
        icon='ph--play--fill'
        label='Play the call'
        disabled={status !== 'ready'}
        data-testid='product-demo.play'
        onClick={handlePlay}
      />
      <span className='text-sm text-description'>
        {status === 'seeding' && 'Setting up Alien Labs…'}
        {status === 'ready' && `${MEETING_NAME}: Astrid Holm, Lucía Ferreira and ${AGENT_NAME}`}
        {status === 'playing' && line}
        {status === 'done' && 'The call has ended.'}
        {status === 'failed' && 'The demo failed; see the console.'}
      </span>
    </div>
  );
};

/** The path storybook serves the preview from. */
const IFRAME_PATH = '/iframe.html';

const resetIframePath = () => {
  if (window.location.pathname !== IFRAME_PATH) {
    window.history.replaceState(null, '', `${IFRAME_PATH}${window.location.search}`);
  }
};

/**
 * The deck keeps its navigation in the address bar, which inside storybook is the preview iframe's own location, so a
 * remount would boot the new ephemeral client against the previous client's workspace.
 */
const withIframePath: Decorator = (Story) => {
  resetIframePath();
  useEffect(() => resetIframePath, []);
  return <Story />;
};

type StoryArgs = { muted: boolean };

/** One per story mount: the model reads the space from it, and the story fills it in once the space is seeded. */
const world: World = {};

const DefaultStory = ({ muted }: StoryArgs) => <ProductDemo world={world} muted={muted} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/ProductDemo',
  render: DefaultStory,
  decorators: [
    withPluginManager<StoryArgs>({
      capabilities: [Capability.contribute(AppCapabilities.SpaceTemplate, makeTemplate())],
      plugins: [
        // Core: what the deck and navtree need, without onboarding, observability or the PWA.
        AttentionPlugin.make(),
        ClientPlugin.make({
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        ConnectorPlugin.make(),
        DeckPlugin.make({ platform: 'desktop' }),
        GraphPlugin.make(),
        NavTreePlugin.make(),
        PreviewPlugin.make(),
        ProcessManagerPlugin.make(),
        RoutinePlugin.make(),
        SettingsPlugin.make(),
        SpacePlugin.make({}),
        ThemePlugin.make({ appName: 'Composer', platform: 'desktop', followDocument: true }),

        // Content: the plugins behind the objects Alien Labs holds and the ones the call makes.
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(makeKai(world)),
        }),
        CallsPlugin.make(),
        CanvasPlugin.make(),
        CrmPlugin.make(),
        InboxPlugin.make(),
        KanbanPlugin.make(),
        MarkdownPlugin.make(),
        MeetingPlugin.make(),
        ProjectsPlugin.make(),
        // Runs the routine's script in this page, as the app does when EDGE does not host it.
        ScriptPlugin.make(),
        SheetPlugin.make(),
        TablePlugin.make(),
        TasksPlugin.make(),
        ThreadPlugin.make(),
        TranscriptionPlugin.make(),
      ],
    }),
    withIframePath,
  ],
  parameters: {
    layout: 'fullscreen',
  },
  args: { muted: false },
  // The call takes minutes and speaks aloud, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Product demo',
};
