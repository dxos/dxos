//
// Copyright 2026 DXOS.org
//

/**
 * The product demo: a call in Composer where the agent does the work that is asked for.
 *
 * The space is Alien Labs with a quarter of Stripe receipts in its inbox. Play joins the meeting's call, where Astrid,
 * Lucía and Kai are plugin-calls' simulated participants, each played from a track of one scripted conversation. Each
 * line is delivered as the call's transcription once it has been said, and the meeting's participant process (running
 * in this tab) appends it to the transcript. The Annotate nouns routine links the people and companies each line names. A
 * line that names Kai is handed by that process to the meeting's agent session: asked for a sales report, Kai files a
 * task in the Revenue review project, builds a sheet from the receipts, closes the task with the sheet attached, and
 * replies in the transcript. A second ask has Kai draft a follow-up email the same way.
 *
 * Three things stand in for what the app has on a real call: the participants, who are files rather than peers; the
 * calls service, which here delivers the scripted lines instead of RealtimeKit's transcription; and Kai's model,
 * which is scripted (`product-demo/kai.ts`) so the story runs offline and the same way each time. The process, the
 * hand-off, the session, its tools and everything they write are real.
 *
 * The tracks are made by `autocue/product-demo-tracks.mjs` and served from storybook's static directory.
 */

import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import type * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';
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
import * as Service from '@dxos/compute/Service';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as AttentionPlugin from '@dxos/plugin-attention/AttentionPlugin';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as CallsService from '@dxos/plugin-calls/CallsService';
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
import { Config, useClient } from '@dxos/react-client';
import { type Space } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import * as Button from '@dxos/react-ui/Button';
import { Message } from '@dxos/types';

import * as MeetingPlugin from '#meta';
import { Meeting } from '#types';

import { ensureSession } from '../process/meeting-session.ts';
import * as ParticipantControl from '../process/ParticipantControl.ts';
import { type World, findSheet, makeKai } from './product-demo/kai.ts';
import { AGENT_NAME, type Job, MEETING_NAME, REPLIES, type Speaker, SPEAKERS } from './product-demo/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';

/** Kai's tools for the work the call asks for, bound to the meeting's session beside the meeting skill it comes with. */
const SKILLS = [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY];

/** The call the participant process listens to; no RealtimeKit meeting is behind it. */
const CALL_ID = CallsService.MeetingId.make('product-demo');

/** Where storybook serves the call's tracks and their timeline from. */
const MEDIA = '/product-demo';

/** One line of the call on the tracks' clock, in seconds from the moment the call is joined. */
type Line = { speaker: Speaker; job?: Job; start: number; end: number; text: string };
type Timeline = { duration: number; lines: Line[] };

// The call manager refuses to start without an EDGE url; `.invalid` never resolves, so nothing is dialed.
const config = new Config({ runtime: { services: { edge: { url: 'https://edge.invalid/' } } } });

/** How often the transcript is read for Kai's reply, and how long the call waits for one. */
const REPLY_POLL = 500;
const REPLY_TIMEOUT = 120_000;

/**
 * The call's transcription: what Play says is offered here, and the participant process reads it as it would read
 * RealtimeKit's segments.
 */
const segments = Effect.runSync(Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>());

const scriptedCalls: CallsService.Client = {
  joinRoom: () => Effect.die('The demo has no room to join.'),
  findMeeting: () => Effect.succeed(CALL_ID),
  participants: () => Effect.succeed([]),
  transcript: () => Stream.fromQueue(segments),
};

type Status = 'seeding' | 'ready' | 'playing' | 'done' | 'failed';

type Scene = { space: Space; meeting: Meeting.Meeting; feed: Feed.Feed; timeline: Timeline };

const sleep = (millis: number) => new Promise((resolve) => setTimeout(resolve, millis));

/** Kai's lines in the transcript, oldest first: the ones the meeting's reply operation wrote. */
const agentLines = async ({ space, feed }: Scene): Promise<Message.Message[]> => {
  const messages = await space.db.query(Query.select(Filter.type(Message.Message)).from(feed)).run();
  return messages
    .filter((message) => message.properties?.meeting?.agent === true)
    .sort((left, right) => left.created.localeCompare(right.created));
};

/**
 * Creates the demo space, opens its meeting with the participant process listening, and plays the call: a floating
 * control over the app, which is all the story adds to Composer.
 */
const ProductDemo = ({ world }: { world: World }) => {
  const client = useClient();
  const identity = useIdentity();
  const { invokePromise } = Hooks.useOperationInvoker();
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const manager = Hooks.useCapability(Capabilities.ProcessManager);
  // Contributed once the client is up, which can be after this first renders.
  const callManager = Hooks.useOptionalCapability(CallsCapabilities.Manager);
  const [status, setStatus] = useState<Status>('seeding');
  const [scene, setScene] = useState<Scene>();
  const [line, setLine] = useState('');
  // Guards against re-entry while the create is in flight across re-renders.
  const started = useRef(false);
  const abort = useRef<AbortController>(undefined);

  useEffect(() => {
    if (!identity || !callManager || started.current) {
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

        // The meeting's agent session, made now rather than on the first line that names Kai, so it has the tools the
        // call's requests need before one arrives.
        const session = await EffectEx.runAndForwardErrors(
          ensureSession(meeting).pipe(Effect.provide(Database.layer(space.db))),
        );
        const runtime = await EffectEx.runAndForwardErrors(
          Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db))),
        );
        await new AiContext.Binder({ feed: await session.feed.load(), runtime, registry }).use(async (binder) => {
          const bound = new Set(binder.getSkills().map((skill) => Obj.getMeta(skill).key));
          const missing = SKILLS.filter((key) => !bound.has(key));
          if (missing.length > 0) {
            await binder.bind({ skills: missing.map((key) => Ref.fromURI(Skill.registryURI(key))) });
          }
        });

        // In this tab, as the `processHost: local` setting has Start transcription do.
        await EffectEx.runAndForwardErrors(
          ParticipantControl.start(manager, {
            roomId: Obj.getURI(meeting),
            meeting,
            meetingId: CALL_ID,
            location: 'local',
          }),
        );

        const response = await fetch(`${MEDIA}/timeline.json`);
        if (!response.ok) {
          throw new Error('The call has no tracks: run autocue/product-demo-tracks.mjs.');
        }
        const timeline: Timeline = await response.json();
        await callManager.simulate([
          ...Object.entries(SPEAKERS).map(([id, name]) => ({ name, src: `${MEDIA}/${id}.webm` })),
          { name: AGENT_NAME, src: `${MEDIA}/kai.webm`, agent: true },
        ]);
        callManager.setRoomId(Obj.getURI(meeting));

        await invokePromise(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(space.id) });
        const path = GraphPath.getObjectPathFromObject(meeting);
        await invokePromise(LayoutOperation.Open, { subject: [path] });
        // Kai's session beside the meeting, so its work is on screen while the call goes on.
        await invokePromise(LayoutOperation.UpdateCompanion, { subject: '~assistant-chat', anchor: path });
        setScene({ space, meeting, feed, timeline });
        setStatus('ready');
      } catch (error) {
        log.error('product demo seeding failed', { error });
        setStatus('failed');
      }
    })();
  }, [callManager, client, identity, invokePromise, manager, registry, world]);

  /** Waits for Kai's `count`th line, and links what it made where the line mentions it. */
  const awaitReply = useCallback(
    async (scene: Scene, job: Job, count: number, signal: AbortSignal): Promise<Message.Message | undefined> => {
      const deadline = Date.now() + REPLY_TIMEOUT;
      let reply: Message.Message | undefined;
      while (!reply && !signal.aborted && Date.now() < deadline) {
        reply = (await agentLines(scene)).at(count - 1);
        if (!reply) {
          await sleep(REPLY_POLL);
        }
      }
      if (!reply) {
        return undefined;
      }

      const { space, feed } = scene;
      const sheet = job === 'report' ? findSheet(space.db) : undefined;
      const made = sheet ? Ref.make<Obj.Unknown>(sheet) : world.draft ? Ref.fromURI(world.draft) : undefined;
      const text = reply.blocks.find((block) => block._tag === 'transcript')?.text ?? '';
      const quote = REPLIES[job].mention;
      const start = text.indexOf(quote);
      if (made && start >= 0) {
        // An annotation, as the Annotate nouns routine writes for the people and companies a line names.
        const annotation = Message.make({
          parentMessage: reply.id,
          sender: { role: 'assistant', name: AGENT_NAME },
          blocks: [
            {
              _tag: 'annotation',
              message: Ref.make(reply),
              block: 0,
              start,
              end: start + quote.length,
              quote,
              kind: 'proper-noun',
              reference: made,
            },
          ],
        });
        await EffectEx.runAndForwardErrors(
          Feed.append(feed, [annotation]).pipe(Effect.provide(Database.layer(space.db))),
        );
      }
      return reply;
    },
    [world],
  );

  const handlePlay = useCallback(async () => {
    if (!scene || !callManager) {
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    let replies = 0;
    setStatus('playing');
    try {
      // Joining plays every track from the top; called in the click, which is what lets the browser play sound.
      await callManager.join();
      const joined = performance.now();
      /** Waits until the tracks reach `seconds`. */
      const until = (seconds: number) => sleep(Math.max(0, joined + seconds * 1_000 - performance.now()));
      for (const line of scene.timeline.lines) {
        await until(line.start);
        if (signal.aborted) {
          return;
        }
        if (line.speaker === 'kai') {
          setLine(`${AGENT_NAME} is speaking`);
          // Kai's line reaches the transcript from its session rather than from transcription.
          const reply = line.job && (await awaitReply(scene, line.job, ++replies, signal));
          if (!reply) {
            throw new Error(`${AGENT_NAME} did not reply to the ${line.job} request.`);
          }
        } else {
          const speaker = SPEAKERS[line.speaker];
          setLine(`${speaker} is speaking`);
          await until(line.end);
          // After the line is said: transcription delivers a segment once its sentence ends.
          Effect.runSync(
            Queue.offer(segments, {
              speaker,
              text: line.text,
              started: new Date(Date.now() - (line.end - line.start) * 1_000).toISOString(),
            }),
          );
        }
        await until(line.end);
      }
      setLine('');
      setStatus('done');
    } catch (error) {
      log.error('product demo failed', { error });
      setStatus('failed');
    }
  }, [scene, callManager, awaitReply]);

  useEffect(
    () => () => {
      abort.current?.abort();
      void callManager?.simulate(undefined);
    },
    [callManager],
  );

  return (
    <div
      // Over the sidebar's empty foot, clear of the call's own toolbar.
      className='fixed bottom-4 left-28 z-50 flex items-center gap-3 rounded-md border border-separator bg-base-surface px-3 py-2 shadow-lg'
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
        {status === 'ready' && MEETING_NAME}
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

/** The model reads the space from it, and the story fills it in once the space is seeded. */
const world: World = {};

const DefaultStory = () => <ProductDemo world={world} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/ProductDemo',
  render: DefaultStory,
  decorators: [
    withPluginManager({
      capabilities: [
        Capability.contribute(AppCapabilities.SpaceTemplate, makeTemplate()),
        // Outranks plugin-calls' own application-wide one, which needs a joined RealtimeKit call to have a transcript.
        Capability.contribute(
          Capabilities.ServiceProvider,
          Service.provide(CallsService.Contract, {
            lifecycle: 'process',
            make: () => Layer.succeed(CallsService.Contract, scriptedCalls),
          }),
        ),
      ],
      plugins: [
        // Core: what the deck and navtree need, without onboarding, observability or the PWA.
        AttentionPlugin.make(),
        ClientPlugin.make({
          config,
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
        // The call itself: its tiles in the meeting's Call tab, and its sound.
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
  // The call takes minutes and speaks aloud, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Product demo',
};
