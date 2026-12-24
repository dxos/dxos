//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import { Obj } from '@dxos/echo';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as OutlineOperation from '@dxos/plugin-tasks/OutlineOperation';
import { Loading } from '@dxos/react-ui/testing';

import { storyParameters, submitPrompt } from '../../testing/index.ts';
import { OutlineSplit, createOutlineDecorators, scriptToolTurn, useOutline } from '../../testing/outline-story.tsx';

const PROMPT = 'Tick off the date and add a step to order the cake';
const REPLY = 'Ticked off the date and added the cake.';

/** The outline on screen, read when the scripted tool call is emitted. */
let outlineUri: string | undefined;

const script = scriptToolTurn(
  Skill.toolName(OutlineOperation.UpdateOutline),
  () => ({
    outline: outlineUri,
    items: [
      { title: 'Agree the date', done: true },
      { title: 'Order the cake', done: false },
    ],
  }),
  REPLY,
);

const DefaultStory = () => {
  const outline = useOutline();
  outlineUri = outline && Obj.getURI(outline).toString();

  const { invokePromise } = Hooks.useOperationInvoker();
  const [chat, setChat] = useState<Agent.Session>();
  useEffect(() => {
    if (outline) {
      // As the companion does on opening: finds or creates the outline's chat, bound to the outline and its skill.
      void invokePromise(
        AssistantOperation.EnsureCompanionChat,
        { companionTo: outline },
        { spaceId: Obj.getDatabase(outline)?.spaceId },
      ).then(({ data }) => setChat(data?.chat));
    }
  }, [outline, invokePromise]);

  return outline && chat ? <OutlineSplit outline={outline} chat={chat} /> : <Loading />;
};

const meta = {
  title: 'stories/stories-assistant/outline/OutlineChat',
  render: DefaultStory,
  parameters: storyParameters,
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** An outline beside an agent that edits it, on the real model: "Break the venue into three steps". */
export const Default: Story = {
  decorators: createOutlineDecorators(),
};

/** Asking in the chat changes the outline beside it. Only the model is scripted. */
export const Test: Story = {
  decorators: createOutlineDecorators(script),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const outline = within(await canvas.findByTestId('story.outline', undefined, { timeout: 30_000 }));
    await outline.findByText('Agree the date', undefined, { timeout: 20_000 });

    await submitPrompt(canvasElement, PROMPT);
    await outline.findByText('Order the cake', undefined, { timeout: 30_000 });
    await waitFor(() => expect(outline.getAllByRole('checkbox', { checked: true })).toHaveLength(1));
    // What was not asked about is still there.
    // Beside the item that changed, not below it.
    const left = (text: string) => outline.getByText(text).getBoundingClientRect().left;
    await expect(left('Agree the date')).toBe(left('Book the venue'));
    await within(canvas.getByTestId('story.chat')).findByText(REPLY, undefined, { timeout: 30_000 });
  },
};
