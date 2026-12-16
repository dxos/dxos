//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Feed, Filter, Ref } from '@dxos/echo';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as ConnectorsSkill from '@dxos/plugin-connector/ConnectorsSkill';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as CalendarSkill from '@dxos/plugin-inbox/CalendarSkill';
import * as InboxSkill from '@dxos/plugin-inbox/InboxSkill';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MarkdownSkill from '@dxos/plugin-markdown/MarkdownSkill';
import * as TranscriptionSkill from '@dxos/plugin-transcription/TranscriptionSkill';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Event, Message, Transcript } from '@dxos/types';

import { type ChatModuleData, StoryRole } from '../../modules/index.ts';
import {
  config,
  createDecorators,
  createTestMailbox,
  createTestTranscription,
  storyParameters,
} from '../../testing/index.ts';
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/Connectors',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

// Test with prompt: Summarize my mailbox and write the summary in a new document.
export const Default: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [InboxPlugin, MarkdownPlugin, ThreadPlugin] = await Promise.all([
        import('@dxos/plugin-inbox/InboxPlugin'),
        import('@dxos/plugin-markdown/MarkdownPlugin'),
        import('@dxos/plugin-thread/ThreadPlugin'),
      ]);
      return {
        plugins: [InboxPlugin.make(), MarkdownPlugin.make(), ThreadPlugin.make()],
      };
    },
    onInit: async ({ space }) => {
      const mailbox = space.db.add(Mailbox.make({ name: 'Mailbox' }));
      await space.db.flush();
      const feedObj = await mailbox.feed.load();
      const messages = createTestMailbox();
      await space.db.appendToFeed(feedObj, messages);
    },
    types: [Feed.Feed, Mailbox.Mailbox],
    onChatCreated: async ({ db, binder }) => {
      const mailboxes = await db.query(Filter.type(Mailbox.Mailbox)).run();
      const mailbox = mailboxes[0];
      if (mailbox) {
        await binder.bind({ objects: [Ref.make(mailbox)] });
      }
    },
    skills: [AssistantSkill.key, MarkdownSkill.key, InboxSkill.key],
  }),
  args: {
    layout: [[StoryRole.Chat], [StoryRole.Context]],
  },
};

/** {@link WithGmail}'s request. */
const GMAIL_REQUESTS = ['sync my email'];

/**
 * A mailbox beside the connector settings; pick the suggestion above the prompt to sync it.
 */
export const WithGmail: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [InboxPlugin] = await Promise.all([import('@dxos/plugin-inbox/InboxPlugin')]);
      return {
        plugins: [InboxPlugin.make(), ConnectorPlugin.make()],
      };
    },
    config: config.persistent,
    types: [Feed.Feed, Mailbox.Mailbox],
    onInit: async ({ space }) => {
      const mailbox = space.db.add(Mailbox.make({ name: 'Mailbox' }));
      StoryHarness.addToRootCollection(space, [mailbox]);
      return [
        [{ type: StoryRole.Chat, data: { suggestions: GMAIL_REQUESTS } satisfies ChatModuleData }],
        [
          Cell.article(mailbox),
          {
            type: AppSurface.Article,
            data: { subject: `${ConnectorPlugin.meta.profile.key}.space-settings` },
          },
        ],
        [StoryRole.Context],
      ];
    },
    onChatCreated: async ({ db, binder }) => {
      const mailboxes = await db.query(Filter.type(Mailbox.Mailbox)).run();
      const mailbox = mailboxes[0];
      if (mailbox) {
        await binder.bind({ objects: [Ref.make(mailbox)] });
      }
    },
    skills: [AssistantSkill.key, InboxSkill.key],
  }),
};

/**
 * Agent-facing connector prompt surface. The chat is seeded with an assistant turn that emits an
 * `integration-prompt` surface (the `<surface role='integration-prompt' data='{"service":"gmail.com"}' />`
 * content block) so the connector prompt renders inline — the model would emit this, instead of failing,
 * when a request needs a service the user has not connected (see the Connectors skill).
 */
export const WithConnectorPrompt: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [InboxPlugin] = await Promise.all([import('@dxos/plugin-inbox/InboxPlugin')]);
      return {
        plugins: [InboxPlugin.make(), ConnectorPlugin.make()],
      };
    },
    types: [Feed.Feed, Mailbox.Mailbox],
    onChatCreated: async ({ db, chat }) => {
      const feed = await chat.feed.load();
      await db.appendToFeed(feed, [
        Message.make({
          sender: 'assistant',
          blocks: [
            { _tag: 'text', text: 'Gmail is not connected yet. Connect it to continue:' },
            { _tag: 'surface', role: 'integration-prompt', data: { service: 'gmail.com' } },
          ],
        }),
      ]);
    },
    skills: [AssistantSkill.key, ConnectorsSkill.key],
  }),
  args: {
    layout: [[StoryRole.Chat], [StoryRole.Context]],
  },
};

/** A calendar beside the connector settings; pick the suggestion above the prompt to sync it. */
export const WithCalendar: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [InboxPlugin] = await Promise.all([import('@dxos/plugin-inbox/InboxPlugin')]);
      return {
        plugins: [InboxPlugin.make(), ConnectorPlugin.make()],
      };
    },
    types: [Feed.Feed, Calendar.Calendar, Event.Event],
    onInit: async ({ space }) => {
      space.db.add(Calendar.make({ name: 'Calendar' }));
    },
    onChatCreated: async ({ db, binder }) => {
      const calendars = await db.query(Filter.type(Calendar.Calendar)).run();
      const calendar = calendars[0];
      if (calendar) {
        await binder.bind({ objects: [Ref.make(calendar)] });
      }
    },
    skills: [AssistantSkill.key, CalendarSkill.key],
  }),
  args: {
    layout: [
      [{ type: StoryRole.Chat, data: { suggestions: ['Sync my calendar.'] } satisfies ChatModuleData }],
      [{ type: AppSurface.Article, data: { subject: `${ConnectorPlugin.meta.profile.key}.space-settings` } }],
      [StoryRole.Context],
    ],
  },
};

export const WithTranscription: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [TranscriptionPlugin, PreviewPlugin] = await Promise.all([
        import('@dxos/plugin-transcription/TranscriptionPlugin'),
        import('@dxos/plugin-preview/PreviewPlugin'),
      ]);
      return {
        plugins: [TranscriptionPlugin.make(), PreviewPlugin.make()],
      };
    },
    types: [Transcript.Transcript],
    onInit: async ({ space }) => {
      const feed = space.db.add(Feed.make());
      const messages = createTestTranscription();
      await space.db.appendToFeed(feed, messages);
      space.db.add(Transcript.make(Ref.make(feed)));
    },
    onChatCreated: async ({ db, binder }) => {
      const objects = await db.query(Filter.type(Transcript.Transcript)).run();
      await binder.bind({ objects: objects.map((object) => Ref.make(object)) });
    },
    skills: [AssistantSkill.key, TranscriptionSkill.key],
  }),
  args: {
    layout: [[StoryRole.Chat], [StoryRole.Context]],
  },
};
