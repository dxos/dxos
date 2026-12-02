//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { SUITE } from '../../testing/suiteArt.ts';
import { SlideSourceEditor, useSplit } from '../../testing/TestContainer.tsx';
import { GridEditor } from './index.ts';

type StoryProps = {
  /** The markup the story starts from; both panes then edit the same text. */
  content: string;
};

/** The grid beside the markup that draws it: an edit to either shows in the other at once. */
const DefaultStory = ({ content }: StoryProps) => {
  const split = useSplit();
  const [value, setValue] = useState(content);
  useLayoutEffect(() => setValue(content), [content]);

  return (
    <Splitter.Root {...split} orientation='horizontal' resizable classNames='size-full'>
      <Splitter.Panel position='start'>
        <GridEditor.Root value={value} onChange={setValue}>
          <Panel.Root>
            <Panel.Header>
              <GridEditor.Toolbar />
            </Panel.Header>
            <Panel.Body>
              <GridEditor.Content />
            </Panel.Body>
          </Panel.Root>
        </GridEditor.Root>
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <SlideSourceEditor value={value} onChange={setValue} />
      </Splitter.Panel>
    </Splitter.Root>
  );
};

const lines = (...parts: string[]) => parts.join('\n\n');

const NESTED = lines(
  '<Grid cols="2fr 1fr">',
  '<Cell>',
  '# Quarterly review\n\nRevenue grew in every region.',
  '</Cell>',
  '<Cell>',
  '<Grid rows="auto 1fr 1fr">',
  '<Cell>',
  '### Highlights',
  '</Cell>',
  '<Cell>',
  '- New pricing\n- Two launches',
  '</Cell>',
  '<Cell>',
  `![${SUITE[0].label}](${SUITE[0].image})`,
  '</Cell>',
  '</Grid>',
  '</Cell>',
  '</Grid>',
);

const meta = {
  title: 'ui/react-ui-slides/GridEditor',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Two columns in a 2:1 ratio, the second split into three rows of which the first is sized to fit.
 *
 * Test:
 * 1. Click a cell: its border takes the selection colour (orange) and the toolbar's buttons enable.
 * 2. Type in the cell: the markup on the right follows each key.
 * 3. Open "Split into columns" and choose 3: the cell becomes three even cells, and a nested `<Grid cols="3">`
 *    appears in the markup.
 * 4. Drag the boundary between the two outer columns: `cols` on the outer grid changes ratio as you drag.
 * 5. Select a cell and press "Size column to fit": its track becomes `auto`.
 * 6. Press "Make columns even": the tracks return to a count.
 * 7. Edit the markup on the right (change `cols="2fr 1fr"` to `cols="1fr 3fr"`): the grid follows.
 * 8. Select the empty cell made in step 3 and press "Image", then paste an image URL into the field.
 * 9. Press "Remove cell" until one cell of the split is left: the nested grid collapses back into its cell.
 * 10. Press "Undo" (or Cmd/Ctrl-Z in the grid) repeatedly: each step above comes back in turn, a whole drag and a
 *     run of typing as one step each; "Redo" (Shift-Cmd/Ctrl-Z) replays them.
 * 11. Click into a cell's text and press Escape: the cell keeps its one orange border and the caret leaves the text.
 * 12. Press the arrow keys: the selection moves to the cell in that direction; Enter puts the caret back in.
 * 13. Rest the pointer on a toolbar button, move away, and rest on it again: its tooltip opens once and stays.
 */
export const Default: Story = {
  args: { content: NESTED },
};

/** A flat grid written with spans, as decks have them today; it is edited without being rewritten as nested. */
export const Spans: Story = {
  args: {
    content: lines(
      '<Grid cols="3" rows="2">',
      '<Cell colSpan="2">',
      'Two columns',
      '</Cell>',
      '<Cell rowSpan="2">',
      'Two rows',
      '</Cell>',
      '<Cell>',
      'One',
      '</Cell>',
      '<Cell>',
      'One',
      '</Cell>',
      '</Grid>',
    ),
  },
};

/** A grid inside a slide's other markdown; only the grid's own range is rewritten. */
export const InSlide: Story = {
  args: {
    content: lines(
      '---\nlayout: default\n---',
      '# Roadmap',
      '<Grid cols="2">',
      '<Cell>',
      'Now',
      '</Cell>',
      '<Cell>',
      'Next',
      '</Cell>',
      '</Grid>',
      '<!-- Speaker notes. -->',
    ),
  },
};

/** Text with no grid: the toolbar offers to create one. */
export const Empty: Story = {
  args: { content: '' },
};

const cells = (canvasElement: HTMLElement) =>
  canvasElement.querySelectorAll<HTMLElement>('[data-testid="grid-editor.cell"]');

export const SplitTest: Story = {
  args: { content: lines('<Grid>', '<Cell>', 'A', '</Cell>', '</Grid>') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    // 1. One cell to start with; selecting it enables the split.
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await waitFor(() => expect(cells(canvasElement)[0].getAttribute('aria-selected')).toBe('true'));
    // 2. Splitting the only cell into three gives the grid three even columns.
    await userEvent.click(await canvas.findByTestId('grid-editor.split-columns'));
    await userEvent.click(await body.findByTestId('grid-editor.split-columns.3'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    await expect(canvasElement.textContent).toContain('<Grid cols="3">');
    // 3. Splitting one of several cells into two rows nests a grid in it.
    await userEvent.click(await canvas.findByTestId('grid-editor.split-rows'));
    await userEvent.click(await body.findByTestId('grid-editor.split-rows.2'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    await expect(canvasElement.textContent).toContain('<Grid rows="2">');
  },
};

const TWO_CELLS = lines('<Grid cols="2">', '<Cell>', 'A', '</Cell>', '<Cell>', 'B', '</Cell>', '</Grid>');

export const UndoTest: Story = {
  args: { content: lines('<Grid>', '<Cell>', 'A', '</Cell>', '</Grid>') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    // 1. Nothing to undo before the first edit.
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    await expect(await canvas.findByTestId('grid-editor.undo')).toBeDisabled();
    // 2. A split is one step.
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await userEvent.click(await canvas.findByTestId('grid-editor.split-columns'));
    await userEvent.click(await body.findByTestId('grid-editor.split-columns.3'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 3. Undo puts the markup and the selection back.
    await userEvent.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    await expect(canvasElement.textContent).not.toContain('cols="3"');
    await expect(cells(canvasElement)[0].getAttribute('aria-selected')).toBe('true');
    // 4. The keys answer from inside the grid: redo, then undo.
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    await expect(canvasElement.textContent).toContain('<Grid cols="3">');
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    await expect(await canvas.findByTestId('grid-editor.undo')).toBeDisabled();
  },
};

export const FocusTest: Story = {
  args: { content: TWO_CELLS },
  play: async ({ canvasElement }) => {
    const active = () => canvasElement.ownerDocument.activeElement;
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const [first, second] = cells(canvasElement);
    // 1. Enter on a focused cell puts the caret in its editor.
    first.focus();
    await waitFor(() => expect(first.getAttribute('aria-selected')).toBe('true'));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(first.contains(active()) && active() !== first).toBe(true));
    // 2. Escape returns focus to the cell, which stays the one selected.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(active()).toBe(first));
    await expect(first.getAttribute('aria-selected')).toBe('true');
    // 3. An arrow key moves focus, and the selection with it, to the cell in that direction.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(active()).toBe(second));
    await expect(second.getAttribute('aria-selected')).toBe('true');
    await expect(first.getAttribute('aria-selected')).toBe('false');
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(active()).toBe(first));
  },
};
