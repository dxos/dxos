//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, fireEvent, waitFor, within } from 'storybook/test';

import * as Button from '@dxos/react-ui/Button';
import '@dxos/react-ui/theme.css';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { DEFAULT_GEOMETRY, angleOf, arcStep, pointAt, ringRadius } from './geometry.ts';
import * as RadialMenu from './RadialMenu.tsx';

/** Eight entries, so the ring's slots sit every 45° from the top: Undo 0°, Redo 45°, Edit 90°, Delete 135°, … */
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
      {
        id: 'align',
        label: 'Align',
        icon: 'ph--align-left--regular',
        items: [
          { id: 'align-left', label: 'Left', icon: 'ph--align-left--regular' },
          { id: 'align-centre', label: 'Centre', icon: 'ph--align-center-horizontal--regular' },
          { id: 'align-right', label: 'Right', icon: 'ph--align-right--regular' },
        ],
      },
    ],
  },
  { id: 'select-all', label: 'Select all', icon: 'ph--selection-all--regular' },
  { id: 'lock', label: 'Lock', icon: 'ph--lock--regular' },
];

/** The direction (degrees clockwise from the top) of a root item's slot. */
const slotAngle = (id: string) => (360 / ITEMS.length) * ITEMS.findIndex((item) => item.id === id);
const EDIT = slotAngle('edit');
const DELETE = slotAngle('delete');
const ARRANGE = slotAngle('arrange');
const GROUP = slotAngle('group');

const DefaultStory = ({ items, submenuLayout, transitDelay, size, surface }: RadialMenu.RootProps) => {
  const [selection, setSelection] = useState<string>();
  return (
    <RadialMenu.Root
      items={items}
      submenuLayout={submenuLayout}
      transitDelay={transitDelay}
      size={size}
      surface={surface}
      onSelect={(item, path) => setSelection([...path.map((parent) => parent.label), item.label].join(' › '))}
    >
      <RadialMenu.Trigger classNames='dx-cover grid place-items-center'>
        <div className='flex flex-col items-center gap-2 text-sm'>
          <p className='text-[var(--color-fg-muted)]'>
            Right-click to open; click a slice, or hold and draw a stroke. Arrow keys step round the ring; Enter
            selects, Escape goes back.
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
  argTypes: {
    submenuLayout: { control: 'inline-radio', options: ['replace', 'arc'] },
    transitDelay: { control: { type: 'range', min: 0, max: 1000, step: 50 } },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    surface: { control: 'inline-radio', options: ['solid', 'translucent'] },
  },
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof RadialMenu.Root>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { items: ITEMS, submenuLayout: 'replace', size: 'sm', surface: 'solid' },
};

/**
 * Submenus open on hover as arcs beyond their slice: Group › Align opens a second arc. A pointer cutting from Group
 * across Arrange to the arc's anticlockwise end keeps the arc for `transitDelay`; tune it here.
 */
export const Arc: Story = {
  args: { items: ITEMS, submenuLayout: 'arc', transitDelay: 300 },
};

/** The largest size, here with arcs. */
export const Large: Story = {
  args: { items: ITEMS, submenuLayout: 'arc', size: 'lg' },
};

/** One slot per item plus one after the last for an optional lead (a canvas link end's Start/End), evenly spaced. */
const FIXED_STEP = 360 / (ITEMS.length + 1);

/** Commands at fixed angles clockwise from the top; the slot left of the top is the lead's when it is there. */
const FIXED_ITEMS: RadialMenu.ItemData[] = ITEMS.map((item, index) => ({ ...item, angle: FIXED_STEP * index }));

const LEAD_ITEM: RadialMenu.ItemData = {
  id: 'ends',
  label: 'Ends',
  icon: 'ph--arrow-right--regular',
  angle: FIXED_STEP * ITEMS.length,
  items: [
    { id: 'start', label: 'Start', icon: 'ph--arrow-left--regular' },
    { id: 'end', label: 'End', icon: 'ph--arrow-right--regular' },
  ],
};

const FixedAnglesStory = ({ submenuLayout, size, surface }: RadialMenu.RootProps) => {
  const [lead, setLead] = useState(false);
  const [selection, setSelection] = useState<string>();
  return (
    <RadialMenu.Root
      items={lead ? [...FIXED_ITEMS, LEAD_ITEM] : FIXED_ITEMS}
      submenuLayout={submenuLayout}
      size={size}
      surface={surface}
      onSelect={(item, path) => setSelection([...path.map((parent) => parent.label), item.label].join(' › '))}
    >
      <RadialMenu.Trigger classNames='dx-cover grid place-items-center'>
        <div className='flex flex-col items-center gap-2 text-sm'>
          <p className='text-[var(--color-fg-muted)]'>
            Every command has a fixed angle; toggling the lead adds an item left of the top and nothing else moves.
          </p>
          <Button.Root data-testid='toggle-lead' onClick={() => setLead((value) => !value)}>
            {lead ? 'Remove lead' : 'Add lead'}
          </Button.Root>
          <p data-testid='selection'>{selection ?? '—'}</p>
        </div>
      </RadialMenu.Trigger>
      <RadialMenu.Content />
    </RadialMenu.Root>
  );
};

/**
 * Items name their own angles (`ItemData.angle`), so adding or removing one leaves the rest where they were.
 * 1. Without the lead Undo is at the top and the slot left of it is empty.
 * 2. With the lead, Ends takes that slot and nothing else has moved.
 */
export const FixedAngles: Story = {
  args: { items: FIXED_ITEMS, submenuLayout: 'arc' },
  render: FixedAnglesStory,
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
    const angleOfItem = async (name: string) => {
      const rect = (await body.findByRole('menuitem', { name })).getBoundingClientRect();
      return Math.round(angleOf(centre, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }));
    };
    const open = async () => {
      await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
      await body.findByRole('menu', { name: 'Menu' });
    };
    const close = async () => {
      await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
      await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    };

    // 1. No lead.
    await open();
    await expect(await angleOfItem('Undo')).toBe(0);
    await expect(await angleOfItem('Group')).toBe(
      Math.round(FIXED_STEP * ITEMS.findIndex((item) => item.id === 'group')),
    );
    await expect(body.queryByRole('menuitem', { name: 'Ends' })).toBeNull();
    await close();

    // 2. With the lead.
    await fireEvent.click(canvas.getByTestId('toggle-lead'));
    await open();
    await expect(await angleOfItem('Ends')).toBe(Math.round(FIXED_STEP * ITEMS.length));
    await expect(await angleOfItem('Undo')).toBe(0);
    await expect(await angleOfItem('Group')).toBe(
      Math.round(FIXED_STEP * ITEMS.findIndex((item) => item.id === 'group')),
    );
    await close();
  },
};

/** The radius test strokes and clicks are made at: past the dead zone, short of the commit radius. */
const CLICK = 70;

/** Clicks at a point: the press and release select by direction. */
const click = async (point: { clientX: number; clientY: number }) => {
  await fireEvent.pointerMove(document.body, { ...point, buttons: 0 });
  await fireEvent.pointerDown(document.body, { ...point, button: 0, buttons: 1 });
  await fireEvent.pointerUp(document.body, { ...point, button: 0, buttons: 0 });
};

/** A point `reach` px from `from` in direction `angle` (0 is up, clockwise). */
const toward = (from: { x: number; y: number }, angle: number, reach: number) => {
  const { x, y } = pointAt(from, angle, reach);
  return { clientX: x, clientY: y };
};

/**
 * 1. A click-mode right-click opens the ring; clicking towards Edit replaces the ring with its submenu around the same
 *    centre; clicking the centre goes back; Edit again, then Copy, selects it.
 * 2. A held right-click draws a stroke: down-left through Arrange commits its submenu in place, and releasing
 *    downwards picks Send to back.
 * 3. The keyboard: Right steps clockwise from the top, Up anticlockwise past it (wrapping to Lock), Left four times reaches
 *    Delete, and Enter selects it; Right from Undo passes over the disabled Redo.
 * 4. Escape closes the ring.
 * 5. A click past the ring cancels it, selecting nothing, from a submenu too.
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
    await click(toward(centre, EDIT, CLICK));
    const edit = await body.findByRole('menu', { name: 'Edit' });
    // The submenu keeps the ring's centre: Cut 0°, Copy 90°, Paste 180°, Duplicate 270°.
    await expect(edit.style.left).toBe(`${centre.x}px`);
    await expect(edit.style.top).toBe(`${centre.y}px`);
    await click(at);
    await body.findByRole('menu', { name: 'Menu' });
    await click(toward(centre, EDIT, CLICK));
    await body.findByRole('menu', { name: 'Edit' });
    await click(toward(centre, 90, CLICK));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Edit › Copy');

    // 2. Marking mode: the right button is still down when the menu opens.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 2 });
    await body.findByRole('menu', { name: 'Menu' });
    await fireEvent.pointerMove(document.body, { ...toward(centre, ARRANGE, 30), buttons: 2 });
    const commit = toward(centre, ARRANGE, 110);
    await fireEvent.pointerMove(document.body, { ...commit, buttons: 2 });
    await expect(await body.findByRole('menu', { name: 'Arrange' })).toBeVisible();
    // Arrange replaces the ring around the same centre: Bring to front at 0°, Send to back at 180°.
    const backPoint = toward(centre, 180, CLICK);
    await fireEvent.pointerMove(document.body, { ...backPoint, buttons: 2 });
    await fireEvent.pointerUp(document.body, { ...backPoint, button: 2, buttons: 0 });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Arrange › Send to back');

    // 3. Keyboard.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    const menu = await body.findByRole('menu', { name: 'Menu' });
    await waitFor(() => expect(document.activeElement).toBe(menu));
    const highlighted = (name: string) =>
      expect(body.getByRole('menuitem', { name })).toHaveAttribute('data-highlighted');
    await fireEvent.keyDown(menu, { key: 'ArrowRight' });
    await highlighted('Undo');
    await fireEvent.keyDown(menu, { key: 'ArrowDown' });
    await highlighted('Edit');
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    await highlighted('Undo');
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    await highlighted('Lock');
    for (let step = 0; step < 4; step++) {
      await fireEvent.keyDown(menu, { key: 'ArrowLeft' });
    }
    await highlighted('Delete');
    await fireEvent.keyDown(menu, { key: 'Enter' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Delete');

    // 4. Escape closes.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await fireEvent.keyDown(await body.findByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());

    // 5. A click outside cancels.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await click(toward(centre, 180, 200));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await click(toward(centre, EDIT, CLICK));
    await body.findByRole('menu', { name: 'Edit' });
    await click(toward(centre, 90, 200));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Delete');
  },
};

/** Arc layout positions (`sm`): Group's arc (Group, Ungroup, Make object, Align) is centred on Group's slot. */
const ARC1 = ringRadius(1, DEFAULT_GEOMETRY);
const ARC2 = ringRadius(2, DEFAULT_GEOMETRY);
const ALIGN = { angle: GROUP + 1.5 * arcStep(ARC1, DEFAULT_GEOMETRY.arcSpacing), reach: ARC1 };
/** Align's arc (Left, Centre, Right) beyond it: Right is one step clockwise of Align. */
const RIGHT = { angle: ALIGN.angle + arcStep(ARC2, DEFAULT_GEOMETRY.arcSpacing), reach: ARC2 };

/** Group's first arc item (Group), at the arc's anticlockwise end, nearest Arrange. */
const ARC_FIRST = { angle: GROUP - 1.5 * arcStep(ARC1, DEFAULT_GEOMETRY.arcSpacing), reach: ARC1 };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const TEST_TRANSIT_DELAY = 600;

/** The label of the highlighted item, and the ring it sits on. */
const lit = () => {
  const item = document.querySelector('[data-part="item"][data-highlighted]');
  return item ? `${item.getAttribute('data-ring')}:${item.getAttribute('aria-label')}` : undefined;
};

/**
 * 1. Hovering Group opens its submenu as an arc beyond the slice; hovering Align on that arc opens a second arc beyond
 *    it, and clicking Right there selects it.
 * 2. Pointing at another slice closes the arcs.
 * 3. The keyboard: Left three times reaches Group and opens its arc; Enter steps out onto the arc, arrows move along it and stop at
 *    its ends, Enter steps out again onto Align's arc, Escape steps back in, a ring at a time, and then closes.
 * 4. Clicking a submenu slice still replaces the ring with the submenu.
 * 5. A submenu clicked on an arc keeps the arc's parent in the selection's path.
 * 6. Crossing a sibling (Arrange) on the way to Group's arc keeps the arc open; resting on the sibling for the transit
 *    delay swaps to the sibling's arc.
 * 7. Moving on to another sibling restarts the delay: Delete then Arrange, together longer than the delay but each
 *    shorter, keep Group's arc; Arrange's opens a whole delay after the pointer reached it.
 */
export const ArcTest: Story = {
  // A delay long enough that step 7's pauses fall well inside and outside it.
  args: { items: ITEMS, submenuLayout: 'arc', size: 'sm', transitDelay: TEST_TRANSIT_DELAY },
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
    const hover = (angle: number, reach: number) =>
      fireEvent.pointerMove(document.body, { ...toward(centre, angle, reach), buttons: 0 });

    // 1. Hover opens arcs, any depth.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await expect(body.queryByRole('menuitem', { name: 'Ungroup' })).toBeNull();
    await hover(GROUP, CLICK);
    await expect(await body.findByRole('menuitem', { name: 'Ungroup' })).toBeVisible();
    await hover(ALIGN.angle, ALIGN.reach);
    await waitFor(() => expect(lit()).toBe('1:Align'));
    await expect(await body.findByRole('menuitem', { name: 'Right' })).toBeVisible();
    await hover(RIGHT.angle, RIGHT.reach);
    await waitFor(() => expect(lit()).toBe('2:Right'));
    await click(toward(centre, RIGHT.angle, RIGHT.reach));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Group › Align › Right');

    // 2. Another slice closes the arcs.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await hover(GROUP, CLICK);
    await body.findByRole('menuitem', { name: 'Ungroup' });
    await hover(DELETE, CLICK);
    await waitFor(() => expect(body.queryByRole('menuitem', { name: 'Ungroup' })).toBeNull());
    await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());

    // 3. Keyboard.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    const menu = await body.findByRole('menu', { name: 'Menu' });
    await waitFor(() => expect(document.activeElement).toBe(menu));
    const key = (name: string) => fireEvent.keyDown(menu, { key: name });
    await key('ArrowLeft');
    await key('ArrowLeft');
    await key('ArrowLeft');
    await waitFor(() => expect(lit()).toBe('0:Group'));
    await body.findByRole('menuitem', { name: 'Ungroup' });
    await key('Enter');
    await waitFor(() => expect(lit()).toBe('1:Group'));
    await key('ArrowLeft');
    await expect(lit()).toBe('1:Group');
    await key('ArrowRight');
    await key('ArrowRight');
    await key('ArrowRight');
    await waitFor(() => expect(lit()).toBe('1:Align'));
    await body.findByRole('menuitem', { name: 'Centre' });
    await key('ArrowRight');
    await expect(lit()).toBe('1:Align');
    await key('Enter');
    await waitFor(() => expect(lit()).toBe('2:Left'));
    await key('Escape');
    await waitFor(() => expect(lit()).toBe('1:Align'));
    await expect(body.getByRole('menuitem', { name: 'Centre' })).toBeVisible();
    await key('Escape');
    await waitFor(() => expect(lit()).toBe('0:Group'));
    await key('Escape');
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());

    // 4. A click on a submenu slice replaces the ring.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await click(toward(centre, EDIT, CLICK));
    await expect(await body.findByRole('menu', { name: 'Edit' })).toBeVisible();
    await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
    await body.findByRole('menu', { name: 'Menu' });
    await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());

    // 5. A submenu clicked on an arc keeps the arc's parent in the selection's path.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await hover(GROUP, CLICK);
    await hover(ALIGN.angle, ALIGN.reach);
    await waitFor(() => expect(lit()).toBe('1:Align'));
    await click(toward(centre, ALIGN.angle, ALIGN.reach));
    await expect(await body.findByRole('menu', { name: 'Align' })).toBeVisible();
    await click(toward(centre, 240, CLICK));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    await expect(canvas.getByTestId('selection')).toHaveTextContent('Group › Align › Right');

    // 6. Transit over a sibling.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await hover(GROUP, CLICK);
    await body.findByRole('menuitem', { name: 'Ungroup' });
    await hover(ARRANGE, CLICK);
    await waitFor(() => expect(lit()).toBe('0:Arrange'));
    await expect(body.getByRole('menuitem', { name: 'Ungroup' })).toBeVisible();
    await hover(ARC_FIRST.angle, ARC_FIRST.reach);
    await waitFor(() => expect(lit()).toBe('1:Group'));
    await pause(500);
    await expect(body.getByRole('menuitem', { name: 'Ungroup' })).toBeVisible();
    await hover(ARRANGE, CLICK);
    await expect(await body.findByRole('menuitem', { name: 'Send to back' })).toBeVisible();
    await expect(body.queryByRole('menuitem', { name: 'Ungroup' })).toBeNull();
    await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());

    // 7. Another sibling restarts the delay.
    await fireEvent.contextMenu(trigger, { ...at, buttons: 0 });
    await body.findByRole('menu', { name: 'Menu' });
    await hover(GROUP, CLICK);
    await body.findByRole('menuitem', { name: 'Ungroup' });
    await hover(DELETE, CLICK);
    await pause(TEST_TRANSIT_DELAY / 2);
    await hover(ARRANGE, CLICK);
    await pause((TEST_TRANSIT_DELAY * 2) / 3);
    await expect(body.getByRole('menuitem', { name: 'Ungroup' })).toBeVisible();
    await expect(await body.findByRole('menuitem', { name: 'Send to back' })).toBeVisible();
    await fireEvent.keyDown(body.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
  },
};
