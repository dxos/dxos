//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Routine from '@dxos/compute/Routine';
import * as Skill from '@dxos/compute/Skill';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Query, Ref, Tag } from '@dxos/echo';
import * as AgentChannels from '@dxos/plugin-agent/AgentChannels';
import * as ArchitectureSpace from '@dxos/plugin-debug/ArchitectureSpace';
import * as DiscordChannel from '@dxos/plugin-discord/DiscordChannel';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as Wire from '@dxos/plugin-routine/Wire';
import { TagIndex, Text } from '@dxos/schema';
import { Channel, Message, Transcript } from '@dxos/types';

import { AGENT_NAME } from '../script.ts';
import { ANNOTATE_NOUNS_SCHEMAS, addAnnotateNouns } from '../seed.ts';
import { DISCORD, EMAIL_CHAT_NAME, MAILBOX_NAME, MEETING_NAME, ROUTINE_NAME } from './script.ts';

export const TEMPLATE_ID = 'com.example.template.meetingDemo.support';

/** The skill that reads and queries the space's objects, which finds the document a question is about. */
export const DATABASE_SKILL = 'org.dxos.skill.database';

/** The skills every session of Kai's answers with: the space's documents are found with one and read with the other. */
export const DOCS_SKILLS = [DATABASE_SKILL, Markdown.SKILL_KEY] as const;

const skillRefs = (keys: readonly string[]) => keys.map((key) => Ref.fromURI(Skill.registryURI(key)));

/** Kai's standing instructions, the same on every channel. */
export const KAI_INSTRUCTIONS = [
  `You are ${AGENT_NAME}, the support agent for DXOS. People ask you how DXOS works by email, on Discord and on calls.`,
  '',
  'Answer only from the Markdown documents of this space (Composer, DXOS, EDGE, HALO, MESH, Plugins, Agents).',
  'For every question: open the document the question is about with the markdown open tool, and answer from what it',
  'says. The documents are in your context; query the space only if the one you need is not.',
  'Name the document and section you answered from. If no document answers the question, say so; never guess.',
  '',
  'Keep answers short: a few sentences on Discord and on a call, a short email otherwise.',
  'On Discord, answer with the Discord reply tool, replying to the message the header names.',
  'On a call, answer with the meeting reply tool, in one or two spoken sentences.',
].join('\n');

/** What the routine does for each message that lands in the support inbox. */
export const ROUTINE_INSTRUCTIONS = [
  `You are ${AGENT_NAME}, the support agent for DXOS. A message has arrived in the support inbox; the input names it.`,
  '',
  '1. Read the message. If it is not a question from a person, or it already has a draft reply, finish without output.',
  '2. Open the Markdown document in your context that answers it.',
  '3. Draft a reply to the message in the mailbox with the draft tool, answering only from the document, and name the',
  '   document and section at the end. Do not send it: a person reviews every draft.',
].join('\n');

export type SupportInput = {
  /** The documents Kai answers from, which the routine's runs have in their context. */
  readonly docs: readonly Markdown.Document[];
};

/**
 * What the story adds to the DXOS Architecture space: Kai, the support inbox and the routine that drafts its replies,
 * the Discord channel Kai answers on, and the meeting the call happens in.
 */
export const Support: SampleSpace.Partial<void, SupportInput> = SampleSpace.partial('meetingDemoSupport', {
  schemas: [
    ...ANNOTATE_NOUNS_SCHEMAS,
    Agent.Agent,
    Agent.Session,
    AgentChannels.AgentChannels,
    Channel.Channel,
    DiscordChannel.DiscordChannel,
    Feed.Feed,
    Instructions.Instructions,
    Mailbox.Mailbox,
    Meeting.Meeting,
    Routine.Routine,
    Tag.Tag,
    TagIndex.TagIndex,
    Text.Text,
    Transcript.Transcript,
    Trigger.Trigger,
  ],
  run: ({ docs }) =>
    Effect.gen(function* () {
      const instructions = yield* Database.add(
        Instructions.make({ name: AGENT_NAME, text: KAI_INSTRUCTIONS, skills: skillRefs(DOCS_SKILLS) }),
      );
      const agent = yield* Database.add(
        Obj.make(Agent.Agent, { name: AGENT_NAME, enabled: true, instructions: Ref.make(instructions) }),
      );

      // Email: the inbox starts empty, since a subscription trigger fires for every message it already holds.
      const mailbox = yield* Database.add(Mailbox.make({ name: MAILBOX_NAME }));
      const mailboxFeed = mailbox.feed.target;
      if (!mailboxFeed) {
        return yield* Effect.fail(new SampleSpace.SampleSpaceError({ context: { reason: 'mailbox-incomplete' } }));
      }
      const chatFeed = yield* Database.add(Feed.make());
      const chat = yield* Database.add(
        Agent.makeSession({
          [Obj.Parent]: agent,
          name: EMAIL_CHAT_NAME,
          feed: Ref.make(chatFeed),
          instructions: Ref.make(instructions),
          // The routine's trigger runs in the page here, and so does the session it works in.
          remote: false,
        }),
      );
      const routine = yield* Database.add(
        Wire.makeRoutine({
          name: ROUTINE_NAME,
          description: `${AGENT_NAME} drafts a reply to each message in the support inbox from the space's documents.`,
          instructions: Instructions.make({
            name: ROUTINE_NAME,
            text: ROUTINE_INSTRUCTIONS,
            skills: skillRefs([...DOCS_SKILLS, Mailbox.SKILL_KEY]),
            objects: [Ref.make(mailbox), ...docs.map((doc) => Ref.make(doc))],
          }),
          trigger: Trigger.make({
            enabled: true,
            spec: Trigger.specSubscription(Query.select(Filter.type(Message.Message)).from(mailboxFeed)),
            // The message that fired the trigger, which the run reads as its input.
            input: { input: '{{event.subject}}', chat: Ref.make(chat) },
            // One draft at a time, so the chat shows one message's work after another's.
            concurrency: 1,
          }),
        }),
      );

      // Discord: the channel EDGE's bot host routes to Kai, as the agent's channel list names it.
      const discord = yield* Database.add(
        Channel.make({
          name: `Discord #${DISCORD.channel}`,
          backend: {
            kind: DiscordChannel.BACKEND_KIND,
            config: DiscordChannel.make({
              applicationId: DISCORD.applicationId,
              guildId: DISCORD.guildId,
              channels: [DISCORD.channelId],
            }),
          },
        }),
      );
      yield* Database.add(AgentChannels.make({ agent, channels: [discord] }));

      // The call: the meeting, with an empty transcript and the routine that annotates its lines.
      const feed = yield* Database.add(Feed.make());
      const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
      const meeting = yield* Database.add(
        Obj.make(Meeting.Meeting, {
          name: MEETING_NAME,
          participants: [],
          transcript: Ref.make(transcript),
          notes: Ref.make(Text.make()),
          summary: Ref.make(Text.make()),
        }),
      );
      yield* addAnnotateNouns(feed);

      yield* SampleSpace.collection('Support', [
        Ref.make(agent),
        Ref.make(mailbox),
        Ref.make(routine),
        Ref.make(discord),
        Ref.make(meeting),
      ]);
    }),
});

/** The DXOS Architecture sample space (plugin-debug), with Kai and its three channels on top. */
const makeDefinition = () => {
  const base = ArchitectureSpace.make();
  return SampleSpace.make({
    space: { ...base.space, name: 'DXOS Support' },
    reference: base.reference,
    partials: { ...base.partials, meetingDemoSupport: Support },
    build: (partials) =>
      Effect.gen(function* () {
        const result = yield* base.build(partials);
        yield* partials.meetingDemoSupport({ docs: Object.values(result.architecture.docs) });
        return result;
      }),
  });
};

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({ id: TEMPLATE_ID, definition: makeDefinition() });
