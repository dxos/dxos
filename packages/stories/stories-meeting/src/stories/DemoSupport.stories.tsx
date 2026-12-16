//
// Copyright 2026 DXOS.org
//

/**
 * One agent, three channels. Kai is the support agent of a space that holds the DXOS architecture documents, and it
 * answers a question on each channel from those documents:
 *
 * - Email: a message arrives in the support inbox, and the "Draft replies" routine (instructions, fired by the
 *   inbox's subscription trigger) has Kai open the HALO document and leave a reply in the drafts.
 * - Discord: a community member names Kai in `#help`; the bot host hands the message to Kai's chat for the channel,
 *   and Kai opens the MESH document and replies through plugin-discord's reply operation.
 * - Call: two people talk, one asks Kai a question, and Kai opens the Plugins document and answers in the transcript.
 *
 * Faked, each at its boundary (`product-demo/README.md`): the call (`simulated`), the model (`scripted`:
 * `support/jobs.ts`), and Discord (`support/discord.ts`: EDGE's bot host, both its halves, over a channel in memory).
 * Real: the space and its documents, the agent and its sessions, the routine and its trigger, the participant
 * process, every tool the model calls (the document reads, the draft, the Discord and meeting replies) and what
 * they write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { AiContext } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import { Database, Filter, type Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as AgentPlugin from '@dxos/plugin-agent/AgentPlugin';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as DiscordPlugin from '@dxos/plugin-discord/DiscordPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import type * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as MeetingSession from '@dxos/plugin-meeting/MeetingSession';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';

import {
  DEFAULT_ARGS,
  type Demo,
  type DemoArgs,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';
import { discordBotProvider, makeDiscordServer } from './product-demo/support/discord.ts';
import { type SupportWorld, activationJob, supportResponders } from './product-demo/support/jobs.ts';
import { DISCORD_HISTORY, MEETING_NAME, SCRIPT } from './product-demo/support/script.ts';
import { DOCS_SKILLS, TEMPLATE_ID, makeTemplate } from './product-demo/support/seed.ts';
import * as SupportInboxSkill from './product-demo/support/SupportInboxSkill.ts';
import { SupportPanels } from './product-demo/support/SupportPanels.tsx';

const server = makeDiscordServer();
DISCORD_HISTORY.forEach(({ author, text }) => server.post(author, text));

const world: SupportWorld = { db: () => demo.world.db };

/** Adds `objects` to the context of the session that keeps its conversation in `session`'s feed. */
const bindObjects = Effect.fnUntraced(function* (session: Agent.Session, objects: Ref.Ref<Obj.Unknown>[]) {
  const feed = yield* Database.load(session.feed);
  const runtime = yield* Effect.context<Database.Service>();
  const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
  yield* Effect.promise(() => binder.bind({ objects }));
}, Effect.scoped);

/**
 * Kai's session for the meeting: where the participant process routes a line when the space holds an agent. The
 * space's documents are put in its context, and in the context of Kai's own chat, which plugin-agent copies into the
 * chat it opens for a channel.
 */
const kaiSession = Effect.fnUntraced(function* (meeting: Meeting.Meeting) {
  const [agent] = yield* Database.query(Filter.type(Agent.Agent)).run;
  if (!agent) {
    return yield* MeetingSession.ensureSession(meeting);
  }
  const docs = yield* Database.query(Filter.type(Markdown.Document)).run;
  const objects = docs.map((doc) => Ref.make<Obj.Unknown>(doc));
  const session = yield* MeetingSession.ensureAgentSession(meeting, agent, { remote: false });
  yield* bindObjects(session, objects);
  const own = yield* Agent.loadSession(agent);
  if (own) {
    yield* bindObjects(own, objects);
  }
  return session;
});

const demo: Demo = defineDemo({
  name: 'support',
  script: SCRIPT,
  jobs: [activationJob],
  responders: supportResponders(world),
  skills: [...DOCS_SKILLS, SupportInboxSkill.key],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  meetingName: MEETING_NAME,
  session: kaiSession,
  // The agent and its channels, the mailbox and its drafts.
  plugins: () => [
    AgentPlugin.make(),
    ConnectorPlugin.make(),
    DiscordPlugin.make(),
    InboxPlugin.make(),
    ThreadPlugin.make(),
  ],
  capabilities: () => [
    discordBotProvider(server),
    Capability.contribute(AppCapabilities.SkillDefinition, SupportInboxSkill.definition),
  ],
  services: () => [{ name: 'Discord', kind: 'simulated bot host', fake: true }],
});

const DefaultStory = (args: DemoArgs) => <SupportPanels demo={demo} server={server} world={world} {...args} />;

const meta = {
  title: 'stories/stories-meeting/demos/Support',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // Three questions take most of two minutes of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Support',
};
