//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Interaction2DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D/Select',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Click selection on the bare layer.
 *
 * Test:
 * 1. A click on a box selects it alone.
 * 2. Shift-click adds a box to the selection, and shift-click on a selected box takes it out.
 * 3. A click on empty canvas clears the selection.
 */
export const ClickTest: Story = {
  play: async ({ canvasElement }) => {
    const { rect, centre, click, selection } = await harness(canvasElement);
    const a = rect('a');

    // 1.
    await click(centre('a'));
    await waitFor(() => expect(selection()).toBe('a'));

    // 2.
    await click(centre('c'), { shiftKey: true });
    await waitFor(() => expect(selection()).toBe('a c'));
    await click(centre('a'), { shiftKey: true });
    await waitFor(() => expect(selection()).toBe('c'));

    // 3.
    await click({ x: a.left - 40, y: a.top - 40 });
    await waitFor(() => expect(selection()).toBe(''));
  },
};

/**
 * Marquee, driven: a drag over empty canvas with Select sweeps a box that selects the shapes it touches.
 *
 * Test:
 * 1. A drag from above A to B's middle draws the box, and its release selects A and B.
 * 2. With Shift held, a sweep over C adds it; the same sweep again takes it out.
 * 3. With Alt held, a sweep over A takes it out of the selection.
 * 4. Escape part way through a Shift drag takes the box away and leaves the selection; the release then changes
 *    nothing. (A plain drag clears the selection as it starts, where 3D waits for the release.)
 * 5. With Pan picked, a drag over empty canvas sweeps no box and selects nothing new.
 */
export const MarqueeTest: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, view, rect, centre, at, drag, press, selection } = await harness(canvasElement);
    const a = rect('a');
    const c = rect('c');
    const marquee = () => canvas.queryByTestId('scene.marquee');
    const aboveA = { x: a.left - 24, y: a.top - 24 };
    const aboveC = { x: c.right + 24, y: c.top - 24 };

    // 1.
    await press(aboveA, centre('b'));
    await waitFor(() => expect(marquee()).not.toBeNull());
    await expect(selection()).toBe('');
    await fireEvent.pointerUp(view, at(centre('b')));
    await waitFor(() => expect(selection()).toBe('a b'));
    await waitFor(() => expect(marquee()).toBeNull());

    // 2.
    await drag(aboveC, centre('c'), { shiftKey: true });
    await waitFor(() => expect(selection()).toBe('a b c'));
    await drag(aboveC, centre('c'), { shiftKey: true });
    await waitFor(() => expect(selection()).toBe('a b'));

    // 3.
    await drag(aboveA, centre('a'), { altKey: true });
    await waitFor(() => expect(selection()).toBe('b'));

    // 4.
    await press(aboveA, centre('a'), { shiftKey: true });
    await waitFor(() => expect(marquee()).not.toBeNull());
    await fireEvent.keyDown(view, { key: 'Escape' });
    await waitFor(() => expect(marquee()).toBeNull());
    await expect(selection()).toBe('b');
    await fireEvent.pointerUp(view, at(centre('a'), { shiftKey: true }));
    await expect(selection()).toBe('b');

    // 5.
    await fireEvent.click(canvas.getByTestId('tool-pan'));
    await press(aboveA, centre('a'));
    await expect(marquee()).toBeNull();
    await fireEvent.pointerUp(view, at(centre('a')));
    await expect(selection()).toBe('b');
  },
};

/**
 * Keys on the bare layer: the shared bindings that `Interaction3D` reads too.
 *
 * Test:
 * 1. With the view focused, the select-all chord selects every shape on the board, and the browser does not select
 *    the page's text.
 * 2. Escape clears the selection.
 * 3. Delete removes the selected box and the links that end on it.
 */
export const KeysTest: Story = {
  play: async ({ canvasElement }) => {
    const { view, centre, click, selection, nodes, links } = await harness(canvasElement);

    // 1.
    const chord = new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true });
    view.focus();
    view.dispatchEvent(chord);
    await waitFor(() => expect(selection()).toBe('a ab b bc c note'));
    await expect(chord.defaultPrevented).toBe(true);

    // 2.
    await fireEvent.keyDown(view, { key: 'Escape' });
    await waitFor(() => expect(selection()).toBe(''));

    // 3.
    await click(centre('b'));
    await waitFor(() => expect(selection()).toBe('b'));
    view.focus();
    await fireEvent.keyDown(view, { key: 'Delete' });
    await waitFor(() => expect(nodes()).not.toContain('b'));
    await expect(links()).toEqual([]);
  },
};
