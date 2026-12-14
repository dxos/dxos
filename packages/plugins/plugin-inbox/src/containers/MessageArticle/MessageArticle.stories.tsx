//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Feed, Filter, Obj, Order, Query, Scope } from '@dxos/echo';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as MarkdownPlugin from '@dxos/plugin-markdown/MarkdownPlugin';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import { Message, Organization, Person } from '@dxos/types';

import * as InboxPlugin from '#meta';
import { initializeMailbox, initializeSummarizedThread, seedSummaries } from '#testing';
import { Mailbox } from '#types';

import { MessageArticle } from './MessageArticle.tsx';

const ATTENDABLE_ID = 'story';

type StoryArgs = {
  /** Number of messages seeded into the single fake thread. */
  length?: number;
  /** Open the thread from its oldest message instead of its most recent. */
  openOldest?: boolean;
  /** Seed a customer thread whose generated summary links people, organizations and documents. */
  summarized?: boolean;
};

/**
 * Renders the seeded mailbox's one thread from its most recent message, the way the `mailboxMessage`
 * graph connector opens one: the article looks the conversation up itself, so a reply added at the db
 * root (see `MessageArticle`'s `openDraft`) is picked up reactively. The article beside the JSON of
 * the selected message lives in `@dxos/stories-inbox`'s `MessageArticle` story.
 */
const DefaultStory = ({ openOldest }: StoryArgs) => {
  const [space] = useSpaces();
  const [mailbox] = useQuery(space?.db, Filter.type(Mailbox.Mailbox));
  const feed = useResolveRef(mailbox?.feed);
  const messages = useQuery(
    space?.db,
    feed
      ? Query.select(Filter.type(Message.Message))
          .from([Scope.space(), Scope.feed(Obj.getURI(feed, { prefer: 'absolute' }))])
          .orderBy(Order.property('created', 'asc'))
      : Query.select(Filter.nothing()),
  );
  const subject = openOldest ? messages[0] : messages[messages.length - 1];

  if (!space?.db || !mailbox || !subject) {
    return <Loading data={{ db: !!space?.db, mailbox: !!mailbox, messages: messages.length }} />;
  }

  return <MessageArticle role='article' subject={subject} mailbox={mailbox} attendableId={ATTENDABLE_ID} />;
};

const meta = {
  title: 'plugins/plugin-inbox/containers/MessageArticle',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args: { length = 8, summarized } }) => ({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            Feed.Feed,
            Mailbox.Mailbox,
            Message.Message,
            Person.Person,
            Organization.Organization,
            Markdown.Document,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              if (summarized) {
                yield* Effect.promise(() => initializeSummarizedThread(defaultSpace.db));
                yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
                return;
              }

              // Thread pool of size 1 assigns every seeded message the same threadId — a single
              // conversation of exactly `length` messages, oldest to newest.
              const mailbox = yield* Effect.promise(() => initializeMailbox(defaultSpace.db, length, 1));
              // Half the conversation carries a derived summary, so the summary tile renders from a
              // realistic mix (the tile shows the newest summarized message, not every one).
              yield* Effect.promise(() => seedSummaries(defaultSpace.db, mailbox));
              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
            }),
        }),
        StorybookPlugin.make({}),
        InboxPlugin.make(),
        // Draws the card for a document link in the summary; people and organizations are the preview plugin's.
        MarkdownPlugin.make(),
        PreviewPlugin.make(),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    length: 8,
  },
};

export const Spec: Story = {
  args: {
    length: 3,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Wait for identity/client/mailbox seeding (all async) to finish and the thread to render. The
    // article looks the conversation up by threadId, so the two older messages appear as collapsed
    // summaries only once that query resolves; the opened (most recent) message is the one expanded, so
    // exactly one Reply All shows.
    const replyButtons = await canvas.findAllByRole('button', { name: 'Reply All' }, { timeout: 12_000 });
    await expect(replyButtons).toHaveLength(1);
    await waitFor(() => expect(canvas.getAllByTestId('message.expand')).toHaveLength(2), { timeout: 5_000 });

    // The conversation's summary is its own tile at the bottom of the stack (not repeated inside the
    // expanded message), sourced from the newest summarized message in the thread.
    const summaryTile = await canvas.findByTestId('conversation.summary', undefined, { timeout: 5_000 });
    await expect(summaryTile).toHaveTextContent(/waiting on a reply/);

    // Reply All on the newest message appends a draft composer inline at the bottom — no navigation.
    await userEvent.click(replyButtons[0]);
    await canvas.findByText('Draft', undefined, { timeout: 5_000 });
    await expect(await canvas.findAllByTestId('edit-email-form', undefined, { timeout: 5_000 })).toHaveLength(1);

    // Pressing it again appends a second draft — multiple drafts per thread are allowed.
    await userEvent.click(canvas.getByRole('button', { name: 'Reply All' }));
    await waitFor(() => expect(canvas.getAllByTestId('edit-email-form')).toHaveLength(2), { timeout: 5_000 });
  },
};

/**
 * A customer thread with a generated summary whose people, organizations and documents are links to ECHO
 * objects; hovering one shows its card.
 */
export const Summarized: Story = {
  args: {
    summarized: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summaryTile = await canvas.findByTestId('conversation.summary', undefined, { timeout: 12_000 });
    await waitFor(() => expect(summaryTile.querySelectorAll('dx-anchor').length).toBeGreaterThanOrEqual(8), {
      timeout: 5_000,
    });
    await expect(summaryTile).toHaveTextContent(/Meridian order form/);
  },
};

export const OpenOlderMessage: Story = {
  args: {
    length: 3,
    openOldest: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Every Reply All button that ever renders. Before the thread query resolves the article holds only the
    // opened (oldest) message; if it were expanded then, it would fold once the thread lands and its button
    // would be left disconnected.
    const seen = new Set<HTMLElement>();
    const record = () => canvas.queryAllByRole('button', { name: 'Reply All' }).forEach((button) => seen.add(button));
    const observer = new MutationObserver(record);
    observer.observe(canvasElement, { childList: true, subtree: true });

    // Only the latest message is expanded: one Reply All, and the other two show as collapsed summaries.
    await waitFor(() => expect(canvas.getAllByTestId('message.expand')).toHaveLength(2), { timeout: 12_000 });
    record();
    observer.disconnect();
    await expect(canvas.getAllByRole('button', { name: 'Reply All' })).toHaveLength(1);
    await expect([...seen].filter((button) => !button.isConnected)).toHaveLength(0);
  },
};
