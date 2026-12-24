//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { commands } from '../ChatEditor/index.ts';
import { ChatComposer, type ChatComposerProps } from './ChatComposer.tsx';

const COMMANDS = [{ sentinel: '/call', description: 'Start a call' }];

const PEOPLE = ['Alice', 'Bob'];

const menu: ChatComposerProps['menu'] = {
  trigger: ['@'],
  filter: false,
  getMenu: ({ text }) => [
    {
      id: 'people',
      items: PEOPLE.filter((name) => name.toLowerCase().startsWith(text.toLowerCase())).map((name) => ({
        id: name,
        label: name,
        onSelect: ({ view, head }) => {
          const insert = `@${name} `;
          view.dispatch({ changes: { from: head, insert }, selection: { anchor: head + insert.length } });
        },
      })),
    },
  ],
};

type StoryProps = Pick<ChatComposerProps, 'emoji' | 'markdown'> & { agent?: boolean };

const DefaultStory = ({ agent, ...props }: StoryProps) => {
  const [sent, setSent] = useState<string[]>([]);
  const [refuse, setRefuse] = useState(false);
  const extensions = useMemo(() => commands({ getCommands: () => COMMANDS }), []);
  const handleSubmit = useCallback(
    (text: string) => {
      if (refuse) {
        return false;
      }
      setSent((sent) => [...sent, text]);
      return true;
    },
    [refuse],
  );

  return (
    <div className='flex flex-col gap-4 w-[30rem]'>
      <ol data-testid='sent'>
        {sent.map((text, index) => (
          <li key={index} className='whitespace-pre-wrap'>
            {text}
          </li>
        ))}
      </ol>
      <ChatComposer
        {...props}
        data-testid='composer'
        extensions={extensions}
        leading={agent && <Icon.Icon icon='ph--sparkle--regular' classNames='mx-2 my-1' />}
        menu={menu}
        placeholder='Write a message...'
        toolbar={agent && <div className='flex justify-end p-1'>Actions</div>}
        onSubmit={handleSubmit}
      />
      <Input.Switch
        label='Host refuses messages'
        checked={refuse}
        onCheckedChange={({ checked }) => setRefuse(checked)}
      />
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-chat/ChatComposer',
  render: DefaultStory,
  decorators: [withTheme()],
  parameters: {
    layout: 'centered',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** With an agent: a status before the text, and actions below it. */
export const Agent: Story = {
  args: { agent: true },
};

const setup = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const input = await within(await canvas.findByTestId('composer')).findByRole('textbox');
  await userEvent.click(input);
  return { canvas, body: within(canvasElement.ownerDocument.body), input, sent: within(canvas.getByTestId('sent')) };
};

/** A refused message keeps its text; an accepted one clears it, keeps focus, and is not restored by undo. */
export const SubmitTest: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    const { canvas, input, sent } = await setup(canvasElement);
    await userEvent.click(canvas.getByRole('switch', { name: 'Host refuses messages' }));
    await userEvent.click(input);
    await userEvent.keyboard('Hello{Enter}');
    await expect(input).toHaveTextContent('Hello');
    await expect(sent.queryAllByRole('listitem')).toHaveLength(0);

    await userEvent.click(canvas.getByRole('switch', { name: 'Host refuses messages' }));
    await userEvent.click(input);
    await userEvent.keyboard('{Enter}');
    await sent.findByText('Hello');
    await waitFor(() => expect(input).not.toHaveTextContent('Hello'));
    await expect(input).toHaveFocus();
    await userEvent.keyboard('{Meta>}z{/Meta}{Control>}z{/Control}');
    await expect(input).not.toHaveTextContent('Hello');
  },
};

/** Enter picks from whichever list is open, and only the next Enter sends. */
export const MenuTest: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    const { body, input, sent } = await setup(canvasElement);
    for (const [typed, option, inserted] of [
      ['/ca', /\/call/, '/call'],
      ['hey @Al', /Alice/, '@Alice'],
      ['ship it :lgt', /lgtm/, '👍'],
    ] as const) {
      await userEvent.keyboard(typed);
      await body.findByText(option, { selector: '[data-part="item-text"], .dx-menu-item-text' });
      // An Enter in the list's first moments is ignored, as one already on its way when it opened.
      await new Promise((resolve) => setTimeout(resolve, 150));
      const count = sent.queryAllByRole('listitem').length;
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(input).toHaveTextContent(inserted));
      await expect(sent.queryAllByRole('listitem')).toHaveLength(count);
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(sent.queryAllByRole('listitem')).toHaveLength(count + 1));
      await waitFor(() => expect(input).not.toHaveTextContent(inserted));
    }
  },
};

/** Markdown formats as it is typed, and is sent as it was written. */
export const MarkdownTest: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    const { input, sent } = await setup(canvasElement);
    await userEvent.keyboard('This is **bold** text');
    await waitFor(() => expect(input).toHaveTextContent('This is bold text'));
    await userEvent.keyboard('{Enter}');
    await sent.findByText('This is **bold** text');
  },
};

/** The input is as tall as its text up to five lines, and scrolls to the caret beyond them. */
export const GrowTest: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    const { input } = await setup(canvasElement);
    const scroller = input.closest<HTMLElement>('.cm-scroller');
    if (!scroller) {
      throw new Error('The editor has no scroller.');
    }

    const lineHeight = scroller.clientHeight;
    for (let line = 2; line <= 7; line++) {
      await userEvent.keyboard('{Shift>}{Enter}{/Shift}text');
      await waitFor(() => expect(scroller.clientHeight).toBe(Math.min(line, 5) * lineHeight));
      await waitFor(() => expect(scroller.scrollTop).toBe(Math.max(line - 5, 0) * lineHeight));
    }

    // A new line is in view before anything is typed on it.
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(scroller.clientHeight).toBe(lineHeight));
    await userEvent.keyboard('text');
    for (let line = 2; line <= 7; line++) {
      await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
      await waitFor(() => expect(scroller.scrollTop).toBe(Math.max(line - 5, 0) * lineHeight));
    }

    // A wrapped line counts as the lines it takes, which depends on the font.
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(scroller.clientHeight).toBe(lineHeight));
    await userEvent.keyboard('wrapped '.repeat(12));
    await waitFor(() => expect(scroller.clientHeight).toBeGreaterThan(lineHeight));
    await expect(input.querySelectorAll('.cm-line')).toHaveLength(1);
    await expect(scroller.clientHeight % lineHeight).toBe(0);
    await expect(scroller.scrollHeight).toBe(scroller.clientHeight);
  },
};
