//
// Copyright 2026 DXOS.org
//

import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Skill from '@dxos/compute/Skill';
import { Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import * as OutlineOperation from '@dxos/plugin-tasks/OutlineOperation';
import * as Status from '@dxos/react-ui/Status';
import { Loading } from '@dxos/react-ui/testing';
import { Task } from '@dxos/types';

import { storyParameters } from '../../testing/index.ts';
import {
  OutlineSplit,
  PRICING,
  createOutlineDecorators,
  scriptToolTurn,
  useCompanion,
  useOutline,
} from '../../testing/outline-story.tsx';

const REQUEST = 'Find me the task about pricing';
const REPLY = 'Linked the pricing task.';

/** What the model would find, read when the scripted tool call is emitted. */
let found: { outline?: string; task?: string } = {};

const script = scriptToolTurn(
  Skill.toolName(OutlineOperation.UpdateOutlineItem),
  // The item comes from the context the outline passed, as it does for a real model.
  ({ text }) => ({
    outline: found.outline,
    item: text.match(/`item` parameter of \S+: (\S+)/)?.[1],
    object: found.task,
  }),
  REPLY,
);

const DefaultStory = () => {
  const outline = useOutline();
  const chat = useCompanion(outline);
  const tasks = useQuery(outline && Obj.getDatabase(outline), Filter.type(Task.Task));
  const task = tasks.find(({ title }) => title === PRICING);
  found = {
    outline: outline && Obj.getURI(outline).toString(),
    task: task && Obj.getURI(task).toString(),
  };

  return outline ? (
    <OutlineSplit
      outline={outline}
      chat={chat}
      fallback={<Status.Empty classNames='grow'>No session yet: assign an item to Kai</Status.Empty>}
    />
  ) : (
    <Loading />
  );
};

const meta = {
  title: 'stories/stories-assistant/outline/OutlineAssign',
  render: DefaultStory,
  parameters: storyParameters,
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * "Assign to Kai" in an item's menu sends the item to the agent, on the real model: try it on "Find me the task about
 * pricing". The answer takes the item's place where it fits in one, and the session shows as the companion.
 */
export const Default: Story = {
  decorators: createOutlineDecorators(),
};

/** The item becomes a reference to the task that was asked for, while the author keeps writing below it. */
export const Test: Story = {
  decorators: createOutlineDecorators(script),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const outline = within(await canvas.findByTestId('story.outline', undefined, { timeout: 30_000 }));
    await outline.findByText('Book the venue', undefined, { timeout: 20_000 });
    await expect(canvas.getByText(/No session yet/)).toBeVisible();

    const getView = () => {
      const content = canvasElement.querySelector<HTMLElement>('[data-testid="story.outline"] .cm-content');
      const view = content && EditorView.findFromDOM(content);
      invariant(view, 'Missing editor.');
      return view;
    };
    await waitFor(
      () => {
        const view = getView();
        view.focus();
        view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) });
        return expect(view.hasFocus).toBe(true);
      },
      { timeout: 10_000 },
    );
    await userEvent.keyboard(`{Enter}${REQUEST}`);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await waitFor(() => {
        const trigger = canvasElement.querySelector<HTMLElement>('[data-testid="story.outline"] .cm-outliner-menu');
        invariant(trigger && trigger.style.display !== 'none', 'No item menu.');
        return trigger;
      }),
    );
    // Offered only once the assistant, which loads after the outline, can take the item.
    await userEvent.click(await body.findByText('Assign to Kai', undefined, { timeout: 10_000 }));
    await outline.findByText('Kai is working…', undefined, { timeout: 10_000 });
    getView().focus();
    await userEvent.keyboard('{Enter}Send the invites');

    await outline.findByRole('button', { name: new RegExp(`Started.*${PRICING}`) }, { timeout: 30_000 });
    const text = getView().state.doc.toString();
    await expect(text).not.toContain(REQUEST);
    await expect(text).toMatch(/\n {2}- \[Review pricing page\]\(echo:[^)]+\)\n {2}- \[ \] Send the invites$/);
    await waitFor(() => expect(outline.queryByText('Kai is working…')).toBeNull(), { timeout: 20_000 });

    // The session it ran in is the outline's companion, and shows what the author wrote.
    const chat = within(canvas.getByTestId('story.chat'));
    await chat.findByText(REPLY, undefined, { timeout: 30_000 });
    await chat.findByText(REQUEST, { selector: '.cm-line' }, { timeout: 10_000 });
  },
};
