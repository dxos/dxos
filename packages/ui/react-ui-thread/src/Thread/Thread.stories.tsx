//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Message as MessageType } from '@dxos/types';

import { translations } from '#translations';

import { createMessages, createReaction, createReply, getStoryMetadata, updateMessageText } from '../testing.ts';
import { type Mention } from '../types.ts';
import { Thread, type ThreadTextboxProps } from './Thread.tsx';

const IDENTITY = { role: 'user' as const, identityDid: 'did:key:alice', name: 'Alice' };

type StoryProps = Pick<ThreadTextboxProps, 'variant'> & { count?: number };

const DefaultStory = ({ count = 12, variant }: StoryProps) => {
  const [messages, setMessages] = useState(() => createMessages(count));
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [search, setSearch] = useState('');
  const filter = useMemo(
    () => (search ? (message: MessageType.Message) => MessageType.extractText(message).includes(search) : undefined),
    [search],
  );

  const handleSend = (text: string) => {
    setMessages((prev) => [...prev, MessageType.make({ sender: IDENTITY, blocks: [{ _tag: 'text', text }] })]);
    return true;
  };

  return (
    <Thread.Root
      getMetadata={getStoryMetadata}
      identityDid={IDENTITY.identityDid}
      mentions={mentions}
      onMessageUpdate={(messageId, text) => updateMessageText(messages, messageId, text)}
      onMessageReply={(messageId, text) => {
        setMessages((prev) => [...prev, createReply(IDENTITY, messageId, text)]);
        return true;
      }}
      onMessageReact={(messageId, emoji, active) =>
        setMessages((prev) => [...prev, createReaction(IDENTITY, messageId, emoji, active)])
      }
      onMessageDelete={(messageId) => setMessages((prev) => prev.filter(({ id }) => id !== messageId))}
    >
      <Thread.Content classNames='dx-grow'>
        <button
          className='sr-only'
          data-testid='append'
          onClick={() => handleSend(`Appended ${messages.length + 1}`)}
        />
        <button
          className='sr-only'
          data-testid='add-mention'
          onClick={() => setMentions((prev) => [...prev, { name: `Member ${prev.length + 1}` }])}
        />
        <input
          className='sr-only'
          data-testid='filter'
          value={search}
          onChange={({ target }) => setSearch(target.value)}
        />
        <Thread.Messages messages={messages} filter={filter} empty='No matches' />
        <Thread.Textbox
          id='composer'
          authorId={IDENTITY.identityDid}
          authorName={IDENTITY.name}
          variant={variant}
          onSend={handleSend}
        />
        <Thread.Status />
      </Thread.Content>
    </Thread.Root>
  );
};

// Reproduces a report that the local identity's own sent messages don't
// appear: renders one message from each of three sender shapes — the local
// identity (matches `Thread.Root`'s `identityDid`), a name-only sender with
// no `identityDid` (e.g. an externally-synced guest, like freeq before
// `echo-message`), and a different identity — to check whether the render
// path itself drops any of them.
const MixedSendersStory = () => {
  const messages = [
    MessageType.make({
      sender: { role: 'user', identityDid: 'did:key:alice', name: 'Alice' },
      blocks: [{ _tag: 'text', text: 'Message from the local identity (Alice).' }],
    }),
    MessageType.make({
      sender: { name: 'guest' },
      blocks: [{ _tag: 'text', text: 'Message from a name-only sender (guest), no identityDid.' }],
    }),
    MessageType.make({
      sender: { role: 'user', identityDid: 'did:key:bob', name: 'Bob' },
      blocks: [{ _tag: 'text', text: 'Message from a different identity (Bob).' }],
    }),
  ];

  return (
    <Thread.Root getMetadata={getStoryMetadata} identityDid={IDENTITY.identityDid}>
      <Thread.Content classNames='dx-grow'>
        <Thread.Messages messages={messages} />
      </Thread.Content>
    </Thread.Root>
  );
};

// Exercises message grouping (consecutive same-sender messages within the
// default 60s window merge into one tile) and both divider kinds: a labeled
// day divider before each calendar day's first message, and a plain (gap)
// divider for a same-day silence over the default 3h threshold.
const GroupedStory = () => {
  const day1 = new Date('2026-07-01T09:00:00.000Z').getTime();
  const day2 = new Date('2026-07-02T09:00:00.000Z').getTime();
  const alice = { role: 'user' as const, identityDid: 'did:key:alice', name: 'Alice' };
  const bob = { role: 'user' as const, identityDid: 'did:key:bob', name: 'Bob' };

  const at = (time: number, sender: typeof alice | typeof bob, text: string) =>
    MessageType.make({ created: new Date(time).toISOString(), sender, blocks: [{ _tag: 'text', text }] });

  const messages = [
    // Same-sender burst within the 60s grouping window: one group, three bodies.
    at(day1, alice, 'First message in a burst.'),
    at(day1 + 10_000, alice, 'Second message, 10s later — same group.'),
    at(day1 + 40_000, alice, 'Third message, 40s after the first — still same group.'),
    // >60s gap, same sender: starts a new group (no divider — gap is well under 3h).
    at(day1 + 120_000, alice, 'New group: 2 minutes after the burst.'),
    // >3h gap, same day: plain (unlabeled) divider, new group.
    at(day1 + 120_000 + 4 * 60 * 60 * 1000, alice, 'After a 4-hour silence — gap divider above.'),
    // Different sender: always starts a new group even within the window.
    at(day1 + 120_000 + 4 * 60 * 60 * 1000 + 5_000, bob, 'Bob replies 5s later — different sender, new group.'),
    // Next calendar day: labeled day divider, new group (day boundary wins over gap boundary).
    at(day2, bob, 'A new day.'),
  ];

  return (
    <Thread.Root getMetadata={getStoryMetadata} identityDid={IDENTITY.identityDid}>
      <Thread.Content classNames='dx-grow'>
        <Thread.Messages messages={messages} />
      </Thread.Content>
    </Thread.Root>
  );
};

const meta = {
  title: 'ui/react-ui-thread/Thread',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const MixedSenders: Story = {
  render: MixedSendersStory,
};

export const Grouped: Story = {
  render: GroupedStory,
};

const getViewport = (canvasElement: HTMLElement) => {
  const viewport = canvasElement.querySelector<HTMLElement>('.dx-scroll-viewport');
  if (!viewport) {
    throw new Error('The thread has no scroll viewport');
  }
  return viewport;
};

/** How far the end of the last message is from the foot of the viewport; positive is empty space below it. */
const getSpaceBelow = (viewport: HTMLElement) => {
  const bottoms = [...viewport.querySelectorAll('[data-index]')].map((tile) => tile.getBoundingClientRect().bottom);
  return viewport.getBoundingClientRect().bottom - Math.max(...bottoms);
};

/** Presses a button of a message's toolbar, which takes the pointer only while the message is hovered or holds focus. */
const press = async (button: HTMLElement) => {
  button.focus();
  await userEvent.click(button);
};

/** The picker is a custom element, whose emoji are in its shadow root. */
const findPickerEmoji = (document: Document, emoji: string) =>
  waitFor(
    () => {
      const button = document
        .querySelector('em-emoji-picker')
        ?.shadowRoot?.querySelector<HTMLElement>(`button[aria-label="${emoji}"]`);
      if (!button) {
        throw new Error(`The picker does not show ${emoji}`);
      }
      return button;
    },
    { timeout: 10_000 },
  );

const expectAtEnd = (viewport: HTMLElement) =>
  waitFor(() => expect(Math.abs(getSpaceBelow(viewport))).toBeLessThanOrEqual(2), { timeout: 5_000 });

/** Whether the messages fade out under the top edge. */
const fadeState = (canvasElement: HTMLElement) =>
  canvasElement.querySelector('[data-part="fade"]')?.getAttribute('data-state');

/** A thread too short to scroll sits on the composer, and the next message arrives there. */
export const ShortTest: Story = {
  tags: ['test'],
  args: { count: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 });
    const viewport = getViewport(canvasElement);
    await expect(viewport.scrollHeight).toBe(viewport.clientHeight);
    await expect(fadeState(canvasElement)).toBe('hidden');
    await expectAtEnd(viewport);

    canvas.getByTestId('append').click();
    await canvas.findByText('Appended 3');
    await expectAtEnd(viewport);
  },
};

/** A long thread opens at its newest message and follows new ones, unless the reader has scrolled up. */
export const LongTest: Story = {
  tags: ['test'],
  args: { count: 60 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 });
    const viewport = getViewport(canvasElement);
    await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(0));
    await waitFor(() => expect(fadeState(canvasElement)).toBe('visible'));
    await expectAtEnd(viewport);

    canvas.getByTestId('append').click();
    await canvas.findByText('Appended 61');
    await expectAtEnd(viewport);

    // Following takes a few frames to settle, and a reader scrolls after them.
    await new Promise((resolve) => setTimeout(resolve, 200));
    const newest = canvas.getByTestId('thread.scroll-to-bottom');
    await expect(newest).toBeDisabled();
    viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    viewport.scrollTop = 0;
    await waitFor(() => expect(canvas.queryByText('Appended 61')).toBeNull());
    canvas.getByTestId('append').click();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(viewport.scrollTop).toBeLessThan(100);

    await waitFor(() => expect(newest).toBeEnabled());
    await userEvent.click(newest);
    await canvas.findByText('Appended 62');
    await expectAtEnd(viewport);
    await waitFor(() => expect(newest).toBeDisabled());
  },
};

/** Arrow keys move between messages, scrolling once the current one is out of view, until focus leaves the list. */
export const ArrowsTest: Story = {
  tags: ['test'],
  args: { count: 60 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 });
    const viewport = getViewport(canvasElement);
    await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(0));
    await expectAtEnd(viewport);
    await new Promise((resolve) => setTimeout(resolve, 200));

    const scrollTop = viewport.scrollTop;
    viewport.focus();
    const getCurrent = () => {
      const items = Array.from(canvasElement.querySelectorAll<HTMLElement>('[role="listitem"]'));
      return items.filter((item) => item.querySelector('[aria-current="location"]')).map((item) => item.dataset.index);
    };
    await expect(getCurrent()).toEqual([]);
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(getCurrent()).toEqual(['59']));
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await waitFor(() => expect(getCurrent()).toEqual(['57']));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(getCurrent()).toEqual(['58']));
    await expect(viewport.scrollTop).toBe(scrollTop);

    // As fast as a held key repeats.
    await userEvent.setup({ delay: 30 }).keyboard('{ArrowUp}'.repeat(30));
    await waitFor(() => expect(getCurrent()).toEqual(['28']));
    await waitFor(() => {
      const row = canvasElement.querySelector('[aria-current="location"]')?.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      return expect(row && row.top >= bounds.top && row.bottom <= bounds.bottom).toBe(true);
    });

    // A press moves it, and the arrows go on from there.
    const pressed = canvasElement.querySelector('[data-index="30"] .cm-line');
    if (!pressed) {
      throw new Error('Message 30 is not mounted');
    }
    viewport.blur();
    await userEvent.click(pressed);
    await expect(viewport).toHaveFocus();
    await waitFor(() => expect(getCurrent()).toEqual(['30']));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(getCurrent()).toEqual(['31']));

    const composer = canvas.getByTestId('thread.reply').querySelector('.cm-content');
    if (!composer) {
      throw new Error('The thread has no composer');
    }
    await userEvent.click(composer);
    await waitFor(() => expect(getCurrent()).toEqual([]));
  },
};

/** A filter hides messages, and the thread is at its end again without it. */
export const FilterTest: Story = {
  tags: ['test'],
  args: { count: 60 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 });
    const viewport = getViewport(canvasElement);
    await expectAtEnd(viewport);

    await userEvent.click(canvas.getByTestId('append'));
    await canvas.findByText('Appended 61');
    const filter = canvas.getByTestId('filter');
    await userEvent.type(filter, 'Appended');
    await waitFor(() => expect(canvas.getAllByTestId('thread.message')).toHaveLength(1));
    await expect(canvas.getByText('Appended 61')).toBeInTheDocument();
    await expectAtEnd(viewport);

    await userEvent.type(filter, ' nothing');
    await expect(await canvas.findByText('No matches')).toBeInTheDocument();

    await userEvent.clear(filter);
    await canvas.findByText('Appended 61');
    await waitFor(() => expect(canvas.queryByText('No matches')).toBeNull());
    await expectAtEnd(viewport);

    // An edit is in place, and the message leaves the list once it no longer matches.
    await userEvent.type(filter, 'Appended');
    await waitFor(() => expect(canvas.getAllByTestId('thread.message')).toHaveLength(1));
    await press(canvas.getByTestId('thread.message.edit'));
    const input = within(canvas.getByTestId('thread.reply')).getByRole('textbox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard('{Control>}a{/Control}{Meta>}a{/Meta}Changed{Enter}');
    await expect(await canvas.findByText('No matches')).toBeInTheDocument();
  },
};

/** The author edits a message in the composer, which gives the draft back however the edit ends. */
export const EditTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    // Looked up each time: an edit has an editor of its own.
    const getReply = () => canvas.getByTestId('thread.reply');
    const getInput = () => within(getReply()).getByRole('textbox');
    const message = (await canvas.findAllByTestId('thread.message'))[0];
    const original = message.textContent;
    await userEvent.click(getInput());
    await userEvent.keyboard('my draft');

    const edit = async (keys: string) => {
      await press(within(message).getByTestId('thread.message.edit'));
      await canvas.findByText('Editing message');
      await waitFor(() => expect(getInput()).toHaveFocus());
      await expect(getInput()).not.toHaveTextContent('my draft');
      await userEvent.keyboard(keys);
    };
    const expectDraft = async () => {
      await waitFor(() => expect(getInput()).toHaveTextContent(/^my draft$/));
      await expect(within(getReply()).queryByText('Editing message')).toBeNull();
      await expect(getInput()).toHaveFocus();
    };

    await edit(' dropped');
    // Escape belongs to the emoji completion until it has looked at what was typed.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await userEvent.keyboard('{Escape}');
    await expectDraft();
    await expect(message.textContent).toBe(original);

    // Undo takes back what was typed in the edit, and stops there.
    await edit(' dropped');
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    const undo = () =>
      fireEvent.keyDown(getInput(), { key: 'z', code: 'KeyZ', keyCode: 90, metaKey: mac, ctrlKey: !mac });
    await undo();
    await waitFor(() => expect(getInput()).not.toHaveTextContent('dropped'));
    const text = getInput().textContent;
    await undo();
    await undo();
    await expect(getInput().textContent).toBe(text);
    await expect(original).toContain(text);
    await userEvent.click(within(getReply()).getByTestId('thread.message.cancel'));
    await expectDraft();
    await expect(message.textContent).toBe(original);

    await edit(' first{Enter}');
    await expectDraft();
    await waitFor(() => expect(message).toHaveTextContent(/ first$/));

    await edit(' second');
    await userEvent.click(within(getReply()).getByTestId('thread.message.save'));
    await expectDraft();
    await waitFor(() => expect(message).toHaveTextContent(/ first second$/));
    await expect(canvas.getAllByTestId('thread.message')).toHaveLength(2);

    // A new mention list rebuilds the editor, which leaves focus where it is.
    const editor = getInput();
    const addMention = canvas.getByTestId('add-mention');
    addMention.focus();
    await userEvent.click(addMention);
    await waitFor(() => expect(getInput()).not.toBe(editor));
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(addMention).toHaveFocus();
  },
};

/** A reply keeps what was typed, names the message it answers, and leads back to it. */
export const ReplyTest: Story = {
  tags: ['test'],
  args: { count: 60, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const composer = await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    const input = await within(composer).findByRole('textbox');
    await canvas.findAllByTestId('thread.message');
    const viewport = getViewport(canvasElement);
    await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(0));
    await expectAtEnd(viewport);
    const original = canvas.getAllByTestId('thread.message').at(-1);
    if (!original) {
      throw new Error('The thread is empty');
    }
    await userEvent.click(input);
    await userEvent.keyboard('Agreed');

    await press(within(original).getByTestId('thread.message.reply'));
    await within(composer).findByText('Replying to Bob');
    await waitFor(() => expect(input).toHaveFocus());
    // The composer has grown by a line, which must not hide the newest message.
    await expectAtEnd(viewport);
    await userEvent.click(within(composer).getByTestId('thread.message.cancel'));
    await waitFor(() => expect(within(composer).queryByText('Replying to Bob')).toBeNull());
    await expect(input).toHaveTextContent(/^Agreed$/);

    await press(within(original).getByTestId('thread.message.reply'));
    await within(composer).findByText('Replying to Bob');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const quote = await canvas.findByTestId('thread.message.quote');
    await expect(quote).toHaveTextContent(/^Bob\w/);
    await expect(within(composer).queryByText('Replying to Bob')).toBeNull();
    await expect(input).not.toHaveTextContent('Agreed');
    await expect(input).toHaveFocus();
    await expectAtEnd(viewport);
  },
};

/** Without a callback to handle it, a button is not offered, on the author's messages either. */
export const ReadOnlyTest: Story = {
  tags: ['test'],
  render: MixedSendersStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 })).toHaveLength(3);
    await expect(canvas.queryByTestId('thread.message.edit')).toBeNull();
    await expect(canvas.queryByTestId('thread.message.delete')).toBeNull();
    await expect(canvas.queryByTestId('thread.message.reply')).toBeNull();
    await expect(canvas.queryByTestId('thread.message.toolbar')).toBeNull();
  },
};

/** Only the author can delete a message, and only others can reply or react to it; deleting the one being edited ends the edit. */
export const DeleteTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [mine, theirs] = await canvas.findAllByTestId('thread.message', undefined, { timeout: 10_000 });
    await expect(within(theirs).queryByTestId('thread.message.delete')).toBeNull();
    await expect(within(theirs).queryByTestId('thread.message.edit')).toBeNull();
    await expect(within(theirs).getByTestId('thread.message.reply')).toBeInTheDocument();
    await expect(within(mine).queryByTestId('thread.message.reply')).toBeNull();
    await expect(within(mine).queryByTestId('thread.message.react')).toBeNull();
    await expect(within(theirs).getAllByTestId('thread.message.react')).toHaveLength(3);

    await press(within(mine).getByTestId('thread.message.edit'));
    await canvas.findByText('Editing message');
    await press(within(mine).getByTestId('thread.message.delete'));
    await waitFor(() => expect(canvas.getAllByTestId('thread.message')).toHaveLength(1));
    await expect(canvas.queryByText('Editing message')).toBeNull();
    await expect(within(canvas.getByTestId('thread.reply')).getByRole('textbox')).toHaveTextContent(/^Enter message/);
  },
};

/** Enter sends and leaves the caret in the emptied input, so the next message can be typed at once. */
export const SendTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reply = await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    const input = await within(reply).findByRole('textbox');
    // The field spans the thread, however short its text.
    await expect(reply.offsetWidth).toBeGreaterThan(canvas.getByTestId('thread').offsetWidth * 0.9);
    await userEvent.click(input);
    for (const text of ['First', 'Second']) {
      await userEvent.keyboard(`${text}{Enter}`);
      const messages = canvas.getByRole('list');
      await within(messages).findByText(text);
      await waitFor(() => expect(within(reply).queryByText(text)).toBeNull());
      await expect(input).toBeInTheDocument();
      await expect(input).toHaveFocus();
    }
  },
};

/** An emoji goes in at the caret, and focus returns to the text. */
export const EmojiTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reply = await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    const input = await within(reply).findByRole('textbox');
    await userEvent.click(input);
    await userEvent.keyboard('Nice work{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}');

    for (const expected of ['Nice 👍work', 'Nice 👍👍work']) {
      await userEvent.click(within(reply).getByRole('button', { name: 'Insert emoji' }));
      const thumb = await findPickerEmoji(canvasElement.ownerDocument, '👍');
      const picker = canvasElement.ownerDocument.querySelector('em-emoji-picker');
      await waitFor(() => {
        const { top, bottom } = picker?.getBoundingClientRect() ?? { top: -1, bottom: Infinity };
        return expect(top >= 0 && bottom <= window.innerHeight).toBe(true);
      });
      // Settled, since the popover can take focus back from the search field a few frames after opening.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await expect(picker?.shadowRoot?.activeElement).toHaveAttribute('type', 'search');
      thumb.click();
      await waitFor(() => expect(input).toHaveTextContent(expected));
      await waitFor(() => expect(input).toHaveFocus());
    }
  },
};

const ReactionsStory = () => {
  const [messages, setMessages] = useState(() => {
    const messages = createMessages(4);
    const dave = { role: 'user' as const, identityDid: 'did:key:dave', name: 'Dave' };
    const carol = { role: 'user' as const, identityDid: 'did:key:carol', name: 'Carol' };
    return [
      ...messages,
      createReaction(carol, messages[0].id, '👍'),
      createReaction(dave, messages[1].id, '👍'),
      createReaction(carol, messages[1].id, '👍'),
      createReaction(IDENTITY, messages[1].id, '🎉'),
    ];
  });

  return (
    <Thread.Root
      getMetadata={getStoryMetadata}
      identityDid={IDENTITY.identityDid}
      onMessageReact={(messageId, emoji, active) =>
        setMessages((prev) => [...prev, createReaction(IDENTITY, messageId, emoji, active)])
      }
    >
      <Thread.Content classNames='dx-grow'>
        <Thread.Messages messages={messages} />
        <Thread.Textbox id='composer' variant='field' onSend={() => true} />
      </Thread.Content>
    </Thread.Root>
  );
};

/** Emojis on a message, the reader's own marked; a reaction takes no row of its own. */
export const Reactions: Story = {
  render: ReactionsStory,
};

/** A click adds the reader to a reaction and takes them off again, on the message and in its toolbar. */
export const ReactionsTest: Story = {
  tags: ['test'],
  render: ReactionsStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByTestId('thread.message')).toHaveLength(4), { timeout: 10_000 });
    const [mine, first, , second] = canvas.getAllByTestId('thread.message');
    const chips = (message: HTMLElement) =>
      within(message)
        .queryAllByTestId('thread.message.reaction')
        .map((chip) => `${chip.textContent}${chip.getAttribute('aria-pressed') === 'true' ? '*' : ''}`);
    await expect(chips(first)).toEqual(['👍2', '🎉1*']);

    // The reader's own message shows what others put on it, but takes nothing from the reader.
    await expect(within(mine).queryByTestId('thread.message.react')).toBeNull();
    await userEvent.click(within(mine).getByTestId('thread.message.reaction'));
    await expect(chips(mine)).toEqual(['👍1']);

    const [thumbs, party] = within(first).getAllByTestId('thread.message.reaction');
    await expect(thumbs).toHaveAccessibleName('👍 2: Dave, Carol');
    await userEvent.click(thumbs);
    await waitFor(() => expect(chips(first)).toEqual(['👍3*', '🎉1*']));
    await userEvent.click(party);
    await waitFor(() => expect(chips(first)).toEqual(['👍3*']));
    await userEvent.click(within(first).getByTestId('thread.message.reaction'));
    await waitFor(() => expect(chips(first)).toEqual(['👍2']));

    const input = await within(canvas.getByTestId('thread.reply')).findByRole('textbox');
    await userEvent.click(input);
    const love = within(second).getByRole('button', { name: 'Love' });
    await fireEvent.click(love);
    await waitFor(() => expect(chips(second)).toEqual(['❤️1*']));
    await expect(input).toHaveFocus();
    await fireEvent.click(love);
    await waitFor(() => expect(chips(second)).toEqual([]));
    await expect(canvas.getAllByTestId('thread.message')).toHaveLength(4);
  },
};

/** Enter picks the emoji a shortcode offers, and only the next Enter sends. */
export const ShortcodeTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reply = await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    const input = await within(reply).findByRole('textbox');
    await userEvent.click(input);
    await userEvent.keyboard('Ship it :lgt');
    await within(canvasElement.ownerDocument.body).findByRole('option', { name: /lgtm/ });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(input).toHaveTextContent('Ship it 👍'));
    await expect(canvas.getAllByTestId('thread.message')).toHaveLength(2);

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getAllByTestId('thread.message')).toHaveLength(3));
    await expect(input).not.toHaveTextContent('👍');
    await expect(input).toHaveFocus();

    // Beyond the common ones, any emoji the picker has.
    await userEvent.keyboard(':avoc');
    await within(canvasElement.ownerDocument.body).findByRole('option', { name: /avocado/ }, { timeout: 10_000 });
    await userEvent.keyboard('ado:');
    await waitFor(() => expect(input).toHaveTextContent(/^🥑$/));
  },
};

/** A sent message renders its markdown, shows its images, and makes no link that would run a script. */
export const MarkdownTest: Story = {
  tags: ['test'],
  args: { count: 2, variant: 'field' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reply = await canvas.findByTestId('thread.reply', undefined, { timeout: 10_000 });
    await userEvent.click(await within(reply).findByRole('textbox'));
    const lines = [
      '**Bold** and `code`',
      '- see [the docs](https://dxos.org)',
      '![missing](https://example.invalid/missing.png)',
      '[run](javascript:alert)',
    ];
    await userEvent.keyboard(lines.map((line) => line.replaceAll('[', '[[')).join('{Shift>}{Enter}{/Shift}'));
    // An image is shown once sent, not while its address is typed.
    await expect(reply).toHaveTextContent('![missing](https://example.invalid/missing.png)');
    await expect(reply.querySelector('img[src*="missing"]')).toBeNull();
    await userEvent.keyboard('{Enter}');
    const messages = canvas.getByRole('list');
    const link = await within(messages).findByText('the docs');
    await expect(link.closest('a')).toHaveAttribute('href', 'https://dxos.org');
    await expect(messages).toHaveTextContent('Bold and code');
    // An image that cannot be loaded leaves its address, so that the message is not blank.
    const address = 'https://example.invalid/missing.png';
    await expect((await within(messages).findByText(address)).closest('a')).toHaveAttribute('href', address);
    await expect(messages).not.toHaveTextContent('![missing]');
    await expect(messages).toHaveTextContent('[run](javascript:alert)');
    await expect(getComputedStyle(within(messages).getByText('run')).textDecorationLine).toBe('none');
    await expect(messages.querySelector('a[href^="javascript"]')).toBeNull();
  },
};
