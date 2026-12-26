//
// Copyright 2026 DXOS.org
//

import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import { Filter, Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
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

type DefaultStoryProps = {
  /** Show the companion from the start, on a chat nothing was sent to yet. */
  companionOpen?: boolean;
};

const DefaultStory = ({ companionOpen = false }: DefaultStoryProps) => {
  const outline = useOutline();
  const saved = useCompanion(outline);
  const unsaved = useUnsavedCompanion(companionOpen ? outline : undefined);
  const chat = companionOpen ? unsaved : saved;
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

/** The chat a companion opened on `outline` shows before anything is sent to it. */
const useUnsavedCompanion = (outline: ReturnType<typeof useOutline>): Agent.Session | undefined => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const [chat, setChat] = useState<Agent.Session>();
  useEffect(() => {
    const db = outline && Obj.getDatabase(outline);
    if (!db) {
      return;
    }
    void (async () => {
      // Storage outlives a story, so an earlier one may have left the outline a chat.
      const children = await db.query(Query.select(Filter.id(outline.id)).children()).run();
      children.filter(Obj.instanceOf(Agent.Session)).forEach((session) => db.remove(session));
      await db.flush({ indexes: true });
      const { data } = await invokePromise(
        AssistantOperation.EnsureCompanionChat,
        { companionTo: outline },
        { spaceId: db.spaceId },
      );
      setChat(data?.chat);
    })();
  }, [outline, invokePromise]);
  return chat;
};

/** Adds an item with `request` at the end of the outline, and assigns it to Kai from its menu. */
const assignItem = async (canvasElement: HTMLElement, request: string) => {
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
  await userEvent.keyboard(`{Enter}${request}`);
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
  await within(canvasElement).findByText('Kai is working…', undefined, { timeout: 10_000 });
  return getView;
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

    const getView = await assignItem(canvasElement, REQUEST);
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

/** A companion already open on the outline shows the turn an assigned item starts in it, while it runs. */
export const TestCompanionOpen: Story = {
  args: { companionOpen: true },
  // Slow enough that the turn is still running when it is looked for.
  decorators: createOutlineDecorators((request, index) => ({ ...script(request, index), delay: 2_000 })),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chat = within(await canvas.findByTestId('story.chat', undefined, { timeout: 30_000 }));
    await chat.findByRole('textbox', undefined, { timeout: 20_000 });
    await expect(chat.queryByTestId('assistant.chat-activity')).toBeNull();

    await assignItem(canvasElement, REQUEST);
    await chat.findByTestId('assistant.chat-activity', undefined, { timeout: 10_000 });
    await chat.findByText(REPLY, undefined, { timeout: 30_000 });
    await waitFor(() => expect(chat.queryByTestId('assistant.chat-activity')).toBeNull(), { timeout: 10_000 });
  },
};
