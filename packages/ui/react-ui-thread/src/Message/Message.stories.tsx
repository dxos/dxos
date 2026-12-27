//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { Obj } from '@dxos/echo';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Message as MessageType } from '@dxos/types';

import { translations } from '#translations';

import { createMessages, getStoryMetadata, updateMessageText } from '../testing.ts';
import { Thread } from '../Thread/index.ts';
import { Message } from './Message.tsx';

type StoryArgs = { editable: boolean };

// Sample messages are authored by 'did:key:alice'; the local identity matches,
// so `editable`, which passes the callback that saves an edit, toggles whether the author's own message shows the edit affordance.
const DefaultStory = ({ editable }: StoryArgs) => {
  const [messages, setMessages] = useState(() => createMessages(1));
  return (
    <Thread.Root
      getMetadata={getStoryMetadata}
      identityDid='did:key:alice'
      onMessageUpdate={editable ? (messageId, text) => updateMessageText(messages, messageId, text) : undefined}
      onMessageDelete={(messageId) => setMessages((prev) => prev.filter(({ id }) => id !== messageId))}
    >
      {messages.map((message) => (
        <Message.Tile key={message.id} message={message} />
      ))}
      {/* Where a message is edited. */}
      {editable && <Thread.Textbox authorId='did:key:alice' authorName='Alice' />}
    </Thread.Root>
  );
};

const meta = {
  title: 'ui/react-ui-thread/Message',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered', classNames: 'border w-card-min-width' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Editable: Story = {
  args: {
    editable: true,
  },
};

export const NonEditable: Story = {
  args: {
    editable: false,
  },
};

/**
 * A message carrying a `change` content-block — the reusable tile for a document suggestion (struck
 * original → proposed text) with Accept/Reject controls, driven by `onAcceptChange`/`onRejectChange`.
 */
const onAcceptChange = fn();
const onRejectChange = fn();

const ChangeStory = (_args: StoryArgs) => {
  const message = useMemo(
    () =>
      Obj.make(MessageType.Message, {
        created: new Date().toISOString(),
        sender: { role: 'user', identityDid: 'did:key:alice', name: 'Alice' },
        blocks: [{ _tag: 'change', before: 'quick brown fox', after: 'nimble auburn fox' }],
      }),
    [],
  );
  return (
    <Thread.Root
      getMetadata={getStoryMetadata}
      identityDid='did:key:alice'
      onAcceptChange={onAcceptChange}
      onRejectChange={onRejectChange}
    >
      <Message.Tile message={message} />
    </Thread.Root>
  );
};

export const WithChange: Story = {
  args: { editable: false },
  render: ChangeStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onAcceptChange.mockClear();
    onRejectChange.mockClear();

    // The change block shows both the struck original and the proposed replacement.
    await canvas.findByText('quick brown fox');
    await canvas.findByText('nimble auburn fox');

    // Accept then reject fire the respective callbacks. Focus reveals the toolbar, which otherwise lets the pointer by.
    const accept = await canvas.findByTestId('thread.message.accept-change');
    accept.focus();
    await userEvent.click(accept);
    await waitFor(() => expect(onAcceptChange).toHaveBeenCalledTimes(1));
    const reject = await canvas.findByTestId('thread.message.reject-change');
    reject.focus();
    await userEvent.click(reject);
    await waitFor(() => expect(onRejectChange).toHaveBeenCalledTimes(1));
  },
};
