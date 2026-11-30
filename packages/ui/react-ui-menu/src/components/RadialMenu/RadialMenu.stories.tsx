//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, fireEvent, waitFor, within } from 'storybook/test';

import '@dxos/react-ui/theme.css';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { pointAt } from './geometry.ts';
import * as RadialMenu from './RadialMenu.tsx';

/** Six entries, so the ring's slots sit every 60° from the top: Undo 0°, Redo 60°, Edit 120°, Delete 180°, … */
const ITEMS: RadialMenu.ItemData[] = [
  { id: 'undo', label: 'Undo', icon: 'ph--arrow-counter-clockwise--regular' },
  { id: 'redo', label: 'Redo', icon: 'ph--arrow-clockwise--regular', disabled: true },
  {
    id: 'edit',
    label: 'Edit',
    icon: 'ph--pencil-simple--regular',
    items: [
      { id: 'cut', label: 'Cut', icon: 'ph--scissors--regular' },
      { id: 'copy', label: 'Copy', icon: 'ph--copy--regular' },
      { id: 'paste', label: 'Paste', icon: 'ph--clipboard--regular' },
      { id: 'duplicate', label: 'Duplicate', icon: 'ph--copy-simple--regular' },
    ],
  },
  { id: 'delete', label: 'Delete', icon: 'ph--trash--regular' },
  {
    id: 'arrange',
    label: 'Arrange',
    icon: 'ph--stack--regular',
    items: [
      { id: 'bring-to-front', label: 'Bring to front', icon: 'ph--arrow-line-up--regular' },
      { id: 'send-to-back', label: 'Send to back', icon: 'ph--arrow-line-down--regular' },
    ],
  },
  {
    id: 'group',
    label: 'Group',
    icon: 'ph--selection-plus--regular',
    items: [
      { id: 'group', label: 'Group', icon: 'ph--selection-plus--regular' },
      { id: 'ungroup', label: 'Ungroup', icon: 'ph--selection-slash--regular' },
      { id: 'make-object', label: 'Make object', icon: 'ph--package--regular' },
    ],
  },
];

const DefaultStory = () => {
  const [selection, setSelection] = useState<string>();
  return (
    <RadialMenu.Root
      items={ITEMS}
      onSelect={(item, path) => setSelection([...path.map((parent) => parent.label), item.label].join(' › '))}
    >
      <RadialMenu.Trigger classNames='dx-cover grid place-items-center'>
        <div className='flex flex-col items-center gap-2 text-sm'>
          <p className='text-[var(--color-fg-muted)]'>
            Right-click to open; click a slice, or hold and draw a stroke. Arrows, Tab, Enter and Escape work too.
          </p>
          <p data-testid='selection'>{selection ?? '—'}</p>
        </div>
      </RadialMenu.Trigger>
      <RadialMenu.Content />
    </RadialMenu.Root>
  );
};

const meta = {
  title: 'ui/react-ui-menu/RadialMenu',
  component: RadialMenu.Root,
  render: DefaultStory,
  decorators: [withTheme()],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof RadialMenu.Root>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { items: ITEMS },
};

/** The radius test strokes and clicks are made at: past the dead zone, short of the commit radius. */
const CLICK = 70;

/** A point `reach` px from `from` in direction `angle` (0 is up, clockwise). */
const toward = (from: { x: number; y: number }, angle: number, reach: number) => {
  const { x, y } = pointAt(from, angle, reach);
  return { clientX: x, clientY: y };
};

/**
 * 1. A click-mode right-click opens the ring; clicking towards Edit opens its submenu; clicking Copy selects it.
 * 2. A held right-click draws a stroke: down-left through Arrange commits its submenu, and releasing up-left picks
 *    Send to back.
 * 3. The keyboard: ArrowDown points at Delete and Enter selects it.
 * 4. Escape closes the ring.
 */
export const Test: Story = {
  args: { items: ITEMS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const trigger = canvasElement.querySelector<HTMLElement>('[data-part="trigger"]');
    await expect(trigger).not.toBeNull();
    if (!trigger) {
      return;
    }
    const centre = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const at = { clientX: centre.x, clientY: centre.y };

    // 1. Click mode: the right button is already up when the menu opens.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await expect(await body.findByRole('menu', { name: 'Menu' })).toBeVisible();
    const editPoint = toward(centre, 120, CLICK);
    await fireEvent.pointerMove(document.body, { ...editPoint, buttons: 0 });
    await fireEvent.pointerDown(document.body, { ...editPoint, button: 0, buttons: 1 });
    await fireEvent.pointerUp(document.body, { ...editPoint, button: 0, buttons: 0 });
    await expect(await body.findByRole('menu', { name: 'Edit' })).toBeVisible();
    // The submenu is centred where Edit was clicked; its parent slot points back at 300°, then Cut 12°, Copy 84°, …
    const editCentre = { x: editPoint.clientX, y: editPoint.clientY };
    const copyPoint = toward(editCentre, 84, CLICK);
    await fireEvent.pointerMove(document.body, { ...copyPoint, buttons: 0 });
    await fireEvent.pointerDown(document.body, { ...copyPoint, button: 0, buttons: 1 });
    await fireEvent.pointerUp(document.body, { ...copyPoint, button: 0, buttons: 0 });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Edit › Copy');

    // 2. Marking mode: the right button is still down when the menu opens.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 2 });
    await body.findByRole('menu', { name: 'Menu' });
    await fireEvent.pointerMove(document.body, { ...toward(centre, 240, 30), buttons: 2 });
    const commit = toward(centre, 240, 110);
    await fireEvent.pointerMove(document.body, { ...commit, buttons: 2 });
    await expect(await body.findByRole('menu', { name: 'Arrange' })).toBeVisible();
    // Arrange's parent slot points back at 60°: Bring to front sits at 180°, Send to back at 300°.
    const backPoint = toward({ x: commit.clientX, y: commit.clientY }, 300, CLICK);
    await fireEvent.pointerMove(document.body, { ...backPoint, buttons: 2 });
    await fireEvent.pointerUp(document.body, { ...backPoint, button: 2, buttons: 0 });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Arrange › Send to back');

    // 3. Keyboard.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    const menu = await body.findByRole('menu', { name: 'Menu' });
    await waitFor(() => expect(document.activeElement).toBe(menu));
    await fireEvent.keyDown(menu, { key: 'ArrowDown' });
    await expect(body.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-highlighted');
    await fireEvent.keyDown(menu, { key: 'Enter' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Delete');

    // 4. Escape closes.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await fireEvent.keyDown(await body.findByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
  },
};
