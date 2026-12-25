//
// Copyright 2026 DXOS.org
//

/**
 * The product demo: a call in Composer where the agent does the work that is asked for.
 *
 * The space is Alien Labs with a quarter of Stripe receipts in its inbox. Play joins the meeting's call, where Astrid,
 * Kofi and Kai are plugin-calls' simulated participants, each played from a track of one scripted conversation. Each
 * line is delivered as the call's transcription once it has been said, and the meeting's participant process (running
 * in this tab) appends it to the transcript. The Annotate nouns routine links the people and companies each line names. A
 * line that names Kai is handed by that process to the meeting's agent session: asked for a sales report, Kai files a
 * task in the Revenue review project, builds a sheet from the receipts, closes the task with the sheet attached, and
 * replies in the transcript. A second ask has Kai draft a follow-up email the same way.
 *
 * The call is behind one boundary, `DemoCall` (`product-demo/call.ts`), and each story picks an implementation:
 *
 * - Product demo: a simulated call (`product-demo/simulated-call.ts`). The participants are files rather than peers,
 *   and the calls service delivers the scripted lines instead of RealtimeKit's transcription, so the story runs
 *   offline and the same way each time.
 * - Real call: a RealtimeKit call on EDGE (`product-demo/real-call.ts`). Each speaker is a peer with its own identity
 *   that publishes its track, and the transcript is whatever RealtimeKit's transcription heard.
 *
 * In both, Kai's model is scripted (`product-demo/kai.ts`, `product-demo/jobs.ts`); the process, the hand-off, the
 * session, its tools and everything they write are real. The scene and the play loop are `product-demo/use-demo.ts`,
 * which the narrow `Demo*` stories run through too.
 *
 * The tracks are made by `autocue/product-demo-tracks.mjs` and served from storybook's static directory.
 */

import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useEffect } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as AttentionPlugin from '@dxos/plugin-attention/AttentionPlugin';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as CanvasPlugin from '@dxos/plugin-canvas/CanvasPlugin';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as CrmPlugin from '@dxos/plugin-crm/CrmPlugin';
import * as DeckPlugin from '@dxos/plugin-deck/DeckPlugin';
import * as DocumentPlugin from '@dxos/plugin-document/DocumentPlugin';
import * as GraphPlugin from '@dxos/plugin-graph/GraphPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as KanbanPlugin from '@dxos/plugin-kanban/KanbanPlugin';
import * as MeetingPlugin from '@dxos/plugin-meeting/MeetingPlugin';
import * as NavTreePlugin from '@dxos/plugin-navtree/NavTreePlugin';
import * as PreviewPlugin from '@dxos/plugin-preview/PreviewPlugin';
import * as ProjectSkill from '@dxos/plugin-projects/ProjectSkill';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as SettingsPlugin from '@dxos/plugin-settings/SettingsPlugin';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as TablePlugin from '@dxos/plugin-table/TablePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as ThemePlugin from '@dxos/plugin-theme/ThemePlugin';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';

import { type Scene } from './product-demo/call.ts';
import {
  type CallKind,
  type DemoArgs,
  DemoControl,
  defineDemo,
  demoAssistantPlugin,
  demoCapabilities,
  demoClientPlugin,
  remountOnArgs,
  useDemo,
} from './product-demo/harness.ts';
import { followUpJob, reportJob } from './product-demo/jobs.ts';
import { SCRIPT } from './product-demo/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';

const demo = defineDemo({
  script: SCRIPT,
  jobs: [reportJob, followUpJob],
  // Kai's tools for the work the call asks for, bound to the meeting's session beside the meeting skill it comes with.
  skills: [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  // The speakers and Kai are heard, so the call is not played without them.
  requireTracks: true,
});

/**
 * Creates the demo space, opens its meeting with the participant process listening, and plays the call: a floating
 * control over the app, which is all the story adds to Composer.
 */
const ProductDemo = ({ kind }: StoryArgs) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const handleScene = useCallback(
    async ({ space, meeting }: Scene) => {
      const path = GraphPath.getObjectPathFromObject(meeting);
      await invokePromise(LayoutOperation.Open, { subject: [path], workspace: GraphPath.getSpacePath(space.id) });
      // Kai's session beside the meeting, so its work is on screen while the call goes on.
      await invokePromise(LayoutOperation.UpdateCompanion, { subject: '~assistant-chat', anchor: path });
    },
    [invokePromise],
  );
  const state = useDemo(demo, { ...toArgs(kind), onScene: handleScene });

  return (
    <DemoControl
      state={state}
      // Over the sidebar's empty foot, clear of the call's own toolbar.
      classNames='fixed bottom-4 left-28 z-50 rounded-md border border-separator bg-base-surface px-3 py-2 shadow-lg'
    />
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

type StoryArgs = { kind: CallKind };

/** The product demo's model is always the scripted one. */
const toArgs = (kind: CallKind): DemoArgs => ({ call: kind, model: 'scripted' });

const DefaultStory = ({ kind }: StoryArgs) => <ProductDemo kind={kind} />;

const meta = {
  title: 'stories/stories-meeting/ProductDemo',
  render: DefaultStory,
  decorators: [
    remountOnArgs(
      withPluginManager<StoryArgs>(({ args }) => ({
        capabilities: demoCapabilities(demo, toArgs(args.kind)),
        plugins: [
          // Core: what the deck and navtree need, without onboarding, observability or the PWA.
          AttentionPlugin.make(),
          demoClientPlugin(toArgs(args.kind)),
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
          demoAssistantPlugin(demo, toArgs(args.kind)),
          // The call itself: its tiles in the meeting's Call tab, and its sound.
          CallsPlugin.make(),
          CanvasPlugin.make(),
          CrmPlugin.make(),
          InboxPlugin.make(),
          KanbanPlugin.make(),
          DocumentPlugin.make(),
          // As `demoPlugins` does: the demo listens in this tab.
          MeetingPlugin.make({ defaultProcessHost: 'local' }),
          ProjectsPlugin.make(),
          // Runs the routine's script in this page, as the app does when EDGE does not host it.
          ScriptPlugin.make(),
          SheetPlugin.make(),
          TablePlugin.make(),
          TasksPlugin.make(),
          ThreadPlugin.make(),
          TranscriptionPlugin.make(),
        ],
      })),
      ['kind'],
    ),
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

/** The simulated call: offline, and the same lines on every run. */
export const Default: Story = {
  name: 'Product demo',
  args: { kind: 'simulated' },
};

/** A RealtimeKit call on EDGE preview, with each speaker a peer publishing its track; what works is what is heard. */
export const RealCall: Story = {
  name: 'Real call',
  args: { kind: 'real' },
};
