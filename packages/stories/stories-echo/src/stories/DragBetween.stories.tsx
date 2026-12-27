//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as mosaicTranslations } from '@dxos/react-ui-mosaic/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { ACCEPT_ALL, ACCEPT_SOME, DragColumns } from '../drag/index.ts';

/** An editor, a list and a kanban side by side, and cards dragged between them. */
const meta = {
  title: 'stories/stories-echo/DragBetween',
  component: DragColumns,
  decorators: [
    withLayout({ layout: 'fullscreen', classNames: 'grid grid-cols-1 grid-rows-1 bg-base-surface' }),
    withRegistry,
    withTheme(),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...editorTranslations, ...mosaicTranslations],
  },
} satisfies Meta<typeof DragColumns>;

export default meta;

type Story = StoryObj<typeof meta>;

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

const dispatchDrag = (element: Element, type: string, dataTransfer: DataTransfer, metaKey = false) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  element.dispatchEvent(
    new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      dataTransfer,
      metaKey,
      clientX: x + width / 2,
      clientY: y + height / 2,
    }),
  );
};

const centre = (element: Element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
};

const get = <T extends Element = Element>(canvasElement: Element, selector: string): T => {
  const element = canvasElement.querySelector<T>(selector);
  if (!element) {
    throw new Error(`missing element: ${selector}`);
  }
  return element;
};

const TARGETS = {
  editor: '[data-testid="drag.editor"] .cm-line:last-child',
  list: '[data-testid="drag.list"] [data-mosaic-container-state]',
  board: '[data-testid="drag.board"] [data-testid="board-column"] [data-mosaic-container-state]',
};

type Target = keyof typeof TARGETS;

/** Drags a card onto a column; `over` runs before the release. */
const drag = async (
  canvasElement: HTMLElement,
  id: string,
  to: Target,
  over?: () => Promise<void>,
  { link = false }: { link?: boolean } = {},
) => {
  const source = get(canvasElement, `[data-testid="drag.chip.${id}"], [data-object-id="${id}"]`);
  // A tile starts a drag only from its handle, which is what pragmatic-dnd finds under the pointer.
  const grip = canvasElement.querySelector(`[data-testid="drag.handle.${id}"]`) ?? source;
  const target = get(canvasElement, TARGETS[to]);
  const dataTransfer = new DataTransfer();
  const { x, y, width, height } = grip.getBoundingClientRect();
  source.dispatchEvent(
    new DragEvent('dragstart', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
      clientX: x + width / 2,
      clientY: y + height / 2,
    }),
  );
  await nextFrame();
  await nextFrame();
  dispatchDrag(target, 'dragenter', dataTransfer);
  dispatchDrag(target, 'dragover', dataTransfer, link);
  try {
    await nextFrame();
    await nextFrame();
    await over?.();
  } finally {
    dispatchDrag(target, 'drop', dataTransfer, link);
    dispatchDrag(target, 'dragend', dataTransfer);
  }
};

/** Whether a column holds a card, in the form that is the column's own. */
const holds = (canvasElement: HTMLElement, column: Target, id: string) =>
  canvasElement.querySelector(
    `[data-testid="drag.${column}"] :is([data-testid="drag.chip.${id}"], [data-object-id="${id}"])`,
  ) !== null;

const expectOnlyIn = (canvasElement: HTMLElement, columns: Target | Target[], id: string) =>
  waitFor(
    () => {
      for (const other of ['editor', 'list', 'board'] as const) {
        void expect(holds(canvasElement, other, id), `${id} in ${other}`).toBe([columns].flat().includes(other));
      }
    },
    { timeout: 5_000 },
  );

const ready = (canvasElement: HTMLElement) =>
  waitFor(() => expect(holds(canvasElement, 'editor', 'ada')).toBe(true), { timeout: 30_000 });

/** Every container accepts every card, which takes the container's form once it is dropped. */
export const Simple: Story = {
  args: { rules: ACCEPT_ALL },
};

/** The dragged card takes the form of the container it is over, and each container refuses some kinds of card. */
export const Advanced: Story = {
  args: { rules: ACCEPT_SOME, morph: true },
};

// The tests are stories of their own, out of the sidebar, since they leave the cards moved.

export const SimpleTest: Story = {
  ...Simple,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    // The list shows that it would take the card, and stops once it has.
    const target = get(canvasElement, TARGETS.list);
    await drag(canvasElement, 'ada', 'list', () =>
      waitFor(() => expect(target).toHaveAttribute('data-focus-state', 'active')),
    );
    await waitFor(() => expect(target).not.toHaveAttribute('data-focus-state'));
    await expectOnlyIn(canvasElement, 'list', 'ada');
    await drag(canvasElement, 'ada', 'board');
    await expectOnlyIn(canvasElement, 'board', 'ada');
    await drag(canvasElement, 'ada', 'editor');
    await expectOnlyIn(canvasElement, 'editor', 'ada');

    // With Command held, the card also stays where it was.
    await drag(
      canvasElement,
      'ada',
      'board',
      async () => {
        await expect(getComputedStyle(get(canvasElement, '[data-testid="drag.chip.ada"]')).opacity).toBe('1');
      },
      { link: true },
    );
    await expectOnlyIn(canvasElement, ['editor', 'board'], 'ada');
    await drag(
      canvasElement,
      'tomas',
      'board',
      () => waitFor(() => expect(holds(canvasElement, 'list', 'tomas')).toBe(true)),
      { link: true },
    );
    await expectOnlyIn(canvasElement, ['list', 'board'], 'tomas');

    // A repeat after the last chip leaves every earlier one in place.
    const repeats = () => canvasElement.querySelectorAll('[data-testid="drag.chip.riverbend"]');
    await drag(canvasElement, 'riverbend', 'editor', undefined, { link: true });
    await waitFor(() => expect(repeats()).toHaveLength(2));
    await expect(repeats()[0].closest('.cm-line')).not.toBe(repeats()[1].closest('.cm-line'));

    // The text can hold several references to one card, and a drag takes only the one that was held.
    const chips = () => canvasElement.querySelectorAll('[data-testid="drag.chip.ada"]');
    await drag(canvasElement, 'ada', 'editor', undefined, { link: true });
    await waitFor(() => expect(chips()).toHaveLength(2));
    await drag(canvasElement, 'ada', 'editor');
    await waitFor(() => expect(chips()).toHaveLength(2));
    await drag(canvasElement, 'ada', 'list');
    await expectOnlyIn(canvasElement, ['editor', 'list', 'board'], 'ada');
    await waitFor(() => expect(chips()).toHaveLength(1));
  },
};

export const AdvancedTest: Story = {
  ...Advanced,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const over = (value: string) => () =>
      waitFor(() => expect(get(canvasElement, '[data-testid="drag.overlay"]')).toHaveAttribute('data-over', value));

    // Picked up, a card keeps its handle, its size and its place under the pointer.
    const tile = get(canvasElement, '[data-object-id="northwind"]').getBoundingClientRect();
    await drag(canvasElement, 'northwind', 'list', async () => {
      await over('list')();
      const overlay = get(canvasElement, '[data-testid="drag.overlay"]');
      const pointer = centre(get(canvasElement, TARGETS.list));
      const grip = centre(get(overlay, '[data-drag-handle]'));
      await expect(overlay.getBoundingClientRect().width).toBeCloseTo(tile.width, 0);
      await expect(overlay.getBoundingClientRect().height).toBeCloseTo(tile.height, 0);
      await expect(grip.x).toBeCloseTo(pointer.x, 0);
      await expect(grip.y).toBeCloseTo(pointer.y, 0);
    });
    await expectOnlyIn(canvasElement, 'list', 'northwind');

    await drag(canvasElement, 'northwind', 'board', over('board'));
    await expectOnlyIn(canvasElement, 'board', 'northwind');
    await drag(canvasElement, 'northwind', 'editor', over('editor'));
    await expectOnlyIn(canvasElement, 'editor', 'northwind');

    await drag(
      canvasElement,
      'tomas',
      'editor',
      () => waitFor(() => expect(get(canvasElement, '[data-testid="drag.overlay"]')).toHaveAttribute('data-link')),
      { link: true },
    );
    await expectOnlyIn(canvasElement, ['editor', 'list'], 'tomas');

    // A person has no place in the kanban, nor a file in the text.
    await drag(canvasElement, 'ada', 'board', over('refused'));
    await expectOnlyIn(canvasElement, 'editor', 'ada');
    await drag(canvasElement, 'contract', 'editor', over('refused'));
    await expectOnlyIn(canvasElement, 'list', 'contract');

    // Until the text is told to accept files.
    const accepts = (column: Target) => within(get<HTMLElement>(canvasElement, `[data-testid="drag.${column}"]`));
    for (const column of ['editor', 'list', 'board'] as const) {
      const group = accepts(column).getByRole('group', { name: 'Accepts' });
      await expect(within(group).getAllByRole('button')).toHaveLength(4);
    }
    const file = accepts('editor').getByRole('button', { name: 'File' });
    await expect(file).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(file);
    await expect(file).toHaveAttribute('aria-pressed', 'true');
    await drag(canvasElement, 'contract', 'editor', over('editor'));
    await expectOnlyIn(canvasElement, 'editor', 'contract');
  },
};
