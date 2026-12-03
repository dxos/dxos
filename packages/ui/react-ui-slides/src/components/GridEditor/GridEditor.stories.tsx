//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type Grid, type GridCell, evenTracks, parseTracks, serializeGrid } from '../../markdown/index.ts';
import { SUITE } from '../../testing/suiteArt.ts';
import { SlideSourceEditor, useSplit } from '../../testing/TestContainer.tsx';
import { GridEditor } from './index.ts';

type StoryProps = {
  /** The markup the story starts from; both panes then edit the same text. */
  content: string;
  /** Width over height the grid is drawn at; absent, it fills the pane. */
  aspectRatio?: number;
  /** Whether a cell's text is made smaller to fit, and the least size it is made, in canvas pixels. */
  autoSize?: boolean;
  minFontSize?: number;
};

/** The grid beside the markup that draws it: an edit to either shows in the other at once. */
const DefaultStory = ({ content, aspectRatio, autoSize, minFontSize }: StoryProps) => {
  const split = useSplit();
  const [value, setValue] = useState(content);
  useLayoutEffect(() => setValue(content), [content]);

  return (
    <Splitter.Root {...split} orientation='horizontal' resizable classNames='size-full'>
      <Splitter.Panel position='start'>
        <GridEditor.Root value={value} onChange={setValue} autoSize={autoSize} minFontSize={minFontSize}>
          <Panel.Root>
            <Panel.Header>
              <GridEditor.Toolbar />
            </Panel.Header>
            <Panel.Body>
              <GridEditor.Content aspectRatio={aspectRatio} />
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

const cell = (content: string | Grid, attributes: Record<string, string> = {}): GridCell => ({
  tag: 'cell',
  attributes,
  content,
});

const grid = ({ cols = '1', rows }: { cols?: string; rows?: string }, ...cells: GridCell[]): Grid => ({
  cols: parseTracks(cols) ?? evenTracks(1),
  rows: (rows !== undefined ? parseTracks(rows) : undefined) ?? [],
  attributes: {},
  cells,
});

/**
 * A slide's usual shape: a header and a footer sized to fit, and between them a body that takes the rest. The footer
 * is three cells, with the name in the first and the slide's number set to the end of the last. Each cell says which
 * it is, so its text takes the theme's size for a title, for content or for a footer.
 */
const page = (body: string | Grid): string =>
  serializeGrid(
    grid(
      { rows: 'auto 1fr auto' },
      cell('Quarterly review', { role: 'header' }),
      cell(body),
      cell(
        grid(
          { cols: '3' },
          cell('DXOS', { role: 'footer' }),
          cell('', { role: 'footer' }),
          cell('<SlideCurrentNo />', { role: 'footer', align: 'end' }),
        ),
      ),
    ),
  );

const meta = {
  title: 'ui/react-ui-slides/GridEditor',
  render: DefaultStory,
  args: { aspectRatio: 16 / 9, autoSize: true, minFontSize: 24 },
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...editorTranslations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * The body in two columns at 2:1, the second split into three rows of which the first is sized to fit.
 *
 * Test:
 * 1. Click a cell: its border takes the selection colour (orange) and the toolbar's buttons enable.
 * 2. Type in the cell: the markup on the right follows each key, indented two spaces for each tag around it.
 *    The editor's toolbar stands above the cell while the caret is in it: select a word and press Bold.
 *    Keep typing past the cell's height: the text is made smaller to fit, down to the least size, then scrolls.
 * 3. Open "Split into columns" and choose 3: the cell becomes three even cells, and a nested `<Grid cols="3">`
 *    appears in the markup.
 * 4. Drag the boundary between the body's two columns: `cols` on the body's grid changes ratio as you drag, and
 *    near the middle the boundary takes the middle, where the grid is written as `cols="2"`. Near a line of the
 *    footer's three columns it takes that line.
 * 5. Select "Highlights" and press "Make columns even": the body's two columns become even, though the cell's own
 *    grid has only rows.
 * 6. With the same cell selected press "Size column to fit": the body's second column becomes `auto`.
 * 7. Edit the markup on the right (change `rows="auto 1fr auto"` to `rows="auto 1fr 96px"`): the grid follows.
 * 8. Select the empty cell made in step 3 and press "Image", then paste an image URL into the field.
 * 9. Select the image under "Highlights" and press "Fill the cell" beside its address: the image covers the cell
 *    and the cell's tag gains `fit="cover"`; "Fit inside the cell" shows the whole image again.
 *     The title is a header in the markup (`role="header"`), and its text is the largest; take the attribute off
 *     and it takes the size of the text under it. Resize the pane: every cell's text keeps its size against the grid.
 * 10. Click into "DXOS" in the footer: the toolbar over the cell has no task list and no table, and ends with the
 *     alignments. Press "Align center", then "Align right": the text moves and the cell's tag takes `align`;
 *     "Align left" takes the attribute off again.
 * 11. Press "Remove cell" until one cell of the split is left: the nested grid collapses back into its cell.
 * 12. Press "Undo" (or Cmd/Ctrl-Z in the grid) repeatedly: each step above comes back in turn, a whole drag and a
 *     run of typing as one step each; "Redo" (Shift-Cmd/Ctrl-Z) replays them.
 * 13. Click into a cell's text and press Escape: the cell keeps its one orange border and the caret leaves the text.
 * 14. Press the arrow keys: the selection moves to the cell in that direction; Enter puts the caret back in.
 * 15. Rest the pointer on a toolbar button, move away, and rest on it again: its tooltip opens once and stays.
 * 16. Click a cell, then click two more with Shift (or Cmd/Ctrl) held: all three take the orange border. Press
 *     "Size column to fit": each of their columns is fitted, and one Undo puts them back. "Split" is off while several are
 *     selected. Shift-click one of them again to take it out; with focus on a cell, Cmd/Ctrl-A selects every cell
 *     and Escape leaves only that one. "Remove cell" takes out every selected cell.
 * 17. Press "Show as presented" at the end of the toolbar: each cell is drawn as the slide presents it, in the slide's
 *     own theme and type, which the editor sets too. No cell moves or changes size; the lines, the handles and the
 *     selection go, and the footer's counter is drawn in place of its tag. Press it again: the editors come back with
 *     the same cell selected.
 */
export const Default: Story = {
  args: {
    content: page(
      grid(
        { cols: '2fr 1fr' },
        cell('## Revenue\n\nRevenue grew in every region.'),
        cell(
          grid(
            { rows: 'auto 1fr 1fr' },
            cell('### Highlights'),
            cell('- New pricing\n- Two launches'),
            cell(`![${SUITE[0].label}](${SUITE[0].image})`),
          ),
        ),
      ),
    ),
  },
};

/** The body in three even columns. */
export const Columns: Story = {
  args: {
    content: page(
      grid(
        { cols: '3' },
        cell('### Now\n\n- Pricing'),
        cell('### Next\n\n- Two launches'),
        cell('### Later\n\n- New regions'),
      ),
    ),
  },
};

/** The body in two even rows. */
export const Rows: Story = {
  args: {
    content: page(grid({ rows: '2' }, cell('## What happened'), cell('## What comes next'))),
  },
};

/** The body with a column of fixed width beside one that takes the rest. */
export const Sidebar: Story = {
  args: {
    content: page(
      grid(
        { cols: '240px 1fr' },
        cell('- Overview\n- Revenue\n- Outlook'),
        cell('## Overview\n\nRevenue grew in every region.'),
      ),
    ),
  },
};

/** The body in two columns and two rows. */
export const Quadrants: Story = {
  args: {
    content: page(
      grid({ cols: '2', rows: '2' }, cell('### North'), cell('### South'), cell('### East'), cell('### West')),
    ),
  },
};

/**
 * Header, body and footer written as one flat grid with spans, as decks have them today; it is edited without being
 * rewritten as nested.
 */
export const Spans: Story = {
  args: {
    content: lines(
      '<Grid cols="3" rows="auto 1fr auto">',
      '<Cell colSpan="3">',
      '# Quarterly review',
      '</Cell>',
      '<Cell colSpan="2">',
      'Two columns',
      '</Cell>',
      '<Cell>',
      'One',
      '</Cell>',
      '<Cell colSpan="3">',
      'DXOS · Q3 2026',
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
      page(grid({ cols: '2' }, cell('Now'), cell('Next'))),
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

export const DistributeTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 1. "Highlights" stands in a grid of rows, itself the second of the body's two uneven columns.
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(8));
    await expect(canvasElement.textContent).toContain('<Grid cols="2fr 1fr">');
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[2] });
    await waitFor(() => expect(cells(canvasElement)[2].getAttribute('aria-selected')).toBe('true'));
    // 2. Making the columns even acts on the columns the cell is seen in, not on its own grid's single one.
    await userEvent.click(await canvas.findByTestId('grid-editor.distribute-columns'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="2">'));
    await expect(canvasElement.textContent).not.toContain('2fr 1fr');
    // 3. Making the rows even acts on the cell's own grid, which is the one divided into rows around it.
    await userEvent.click(await canvas.findByTestId('grid-editor.distribute-rows'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid rows="3">'));
    await expect(canvasElement.textContent).toContain('<Grid rows="auto 1fr auto">');
  },
};

export const AspectTest: Story = {
  args: { ...Default.args, aspectRatio: 4 / 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(8));
    // 1. The grid is drawn at the ratio asked for, inside the space the content has.
    const space = (await canvas.findByTestId('grid-editor.content')).getBoundingClientRect();
    const [root] = await canvas.findAllByRole('grid');
    const drawn = root.getBoundingClientRect();
    await expect(drawn.width / drawn.height).toBeCloseTo(4 / 3, 1);
    await expect(drawn.width).toBeLessThanOrEqual(space.width);
    await expect(drawn.height).toBeLessThanOrEqual(space.height);
  },
};

export const TrackAlignTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(8));
    const left = (path: string) => {
      const cell = canvasElement.querySelector(`[data-path="${path}"]`);
      return cell?.getBoundingClientRect().left ?? Number.NaN;
    };
    // 1. The same share of the same width is the same line: two thirds across the body (`2fr 1fr`) is where the
    //    footer's last of three columns starts.
    await waitFor(() => expect(left('1.1.0')).toBeGreaterThan(0));
    await expect(Math.abs(left('1.1.0') - left('2.2'))).toBeLessThan(0.5);
    // 2. Both grids start at the header's edge.
    await expect(Math.abs(left('1.0') - left('0'))).toBeLessThan(0.5);
    await expect(Math.abs(left('2.0') - left('0'))).toBeLessThan(0.5);
  },
};

/** Drags a boundary's handle along its axis, to `to` in the viewport. */
const dragHandle = async (handle: HTMLElement, axis: 'x' | 'y', to: number) => {
  const box = handle.getBoundingClientRect();
  const from = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pointerId: 1 };
  await fireEvent.pointerDown(handle, from);
  await fireEvent.pointerMove(handle, { ...from, ...(axis === 'x' ? { clientX: to } : { clientY: to }) });
  await fireEvent.pointerUp(handle, from);
};

export const SpanDragTest: Story = {
  args: Spans.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    // 1. Three columns, but one boundary to drag: every cell spans across the line between the first two.
    const handles = await canvas.findAllByTestId('grid-editor.handle.cols');
    await expect(handles).toHaveLength(1);
    // 2. The handle stands only between the two cells it divides, not across the header and footer: as long as the
    //    cells and the line above them.
    const [, wide, one] = cells(canvasElement);
    await expect(handles[0].getBoundingClientRect().height).toBeCloseTo(wide.getBoundingClientRect().height + 1, 0);
    // 3. Dragged to the edge, the cell of two columns gives up both of them, not only the one beside the boundary.
    const [root] = await canvas.findAllByRole('grid');
    await dragHandle(handles[0], 'x', root.getBoundingClientRect().left);
    await waitFor(() => expect(wide.getBoundingClientRect().width).toBeLessThan(48));
    await expect(one.getBoundingClientRect().width).toBeGreaterThan(root.getBoundingClientRect().width * 0.8);
  },
};

export const SnapTest: Story = {
  args: {
    content: lines('<Grid cols="2fr 1fr">', '<Cell>', 'A', '</Cell>', '<Cell>', 'B', '</Cell>', '</Grid>'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const [root] = await canvas.findAllByRole('grid');
    const { left, width } = root.getBoundingClientRect();
    const handle = () => canvas.getByTestId('grid-editor.handle.cols');
    // 1. Let go near the middle, the boundary takes the middle: the two columns are written as even.
    await dragHandle(handle(), 'x', left + width / 2 + 5);
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="2">'));
    const [first, second] = cells(canvasElement);
    await expect(first.getBoundingClientRect().width).toBeCloseTo(second.getBoundingClientRect().width, 0);
    // 2. Further from the middle it stays where it is put.
    await dragHandle(handle(), 'x', left + width / 4);
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="0.5fr 1.5fr">'));
  },
};

export const SnapLinesTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(8));
    const right = (path: string) =>
      canvasElement.querySelector(`[data-path="${path}"]`)?.getBoundingClientRect().right ?? Number.NaN;
    // The body's boundary is the tall one; the footer's two stand between its three short cells.
    const handles = await canvas.findAllByTestId('grid-editor.handle.cols');
    const [body] = [...handles].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height);
    // 1. Let go near the footer's first line, the body's boundary takes that line.
    await dragHandle(body, 'x', right('2.0') + 5);
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="1fr 2fr">'));
    await expect(Math.abs(right('1.0') - right('2.0'))).toBeLessThan(0.5);
    // 2. From two even shares too, where a third of the width is not a round share.
    const handle = () => canvas.getAllByTestId('grid-editor.handle.cols')[0];
    const [root] = await canvas.findAllByRole('grid');
    const { left, width } = root.getBoundingClientRect();
    await dragHandle(handle(), 'x', left + width / 2);
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="2">'));
    await dragHandle(handle(), 'x', right('2.0') - 5);
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="1fr 2fr">'));
    await expect(Math.abs(right('1.0') - right('2.0'))).toBeLessThan(0.1);
    // 3. Away from any line it stays where it is put.
    await dragHandle(handle(), 'x', right('2.0') - 40);
    await waitFor(() => expect(right('2.0') - right('1.0')).toBeGreaterThan(30));
  },
};

const BULLETS = [
  'Revenue grew in every region, led by the two newest',
  'Churn fell for the third quarter in a row',
  'Support tickets are answered in under four hours',
  'The mobile app now holds half of all sessions',
  'Hiring is on plan in engineering and behind in sales',
  'Two enterprise pilots became annual contracts',
  'Infrastructure cost per customer is down a fifth',
  'The partner program signed its first ten resellers',
];

const STEPS = [
  'Close the open pilots before the end of the month',
  'Publish the pricing page for the new plans',
  'Move the remaining customers to the new billing system',
  'Hire the two account executives the plan calls for',
  'Ship offline mode to everyone on the mobile app',
  'Review the security audit and schedule its fixes',
  'Run the customer survey and report what it finds',
  'Set the goals for next quarter with each team',
];

/** A bullet list and a numbered list, more than a cell has room for at the default size, beside a cell with room to spare. */
const CROWDED = lines(
  '<Grid cols="2">',
  '<Cell>',
  BULLETS.map((item) => `- ${item}`).join('\n'),
  STEPS.map((item, index) => `${index + 1}. ${item}`).join('\n'),
  '</Cell>',
  '<Cell>',
  'Short',
  '</Cell>',
  '</Grid>',
);

/** A cell's text size in the slide canvas's pixels: what it is drawn at, over the scale the grid is drawn at. */
const textSize = (canvasElement: HTMLElement, cell: HTMLElement): number => {
  const editor = cell.querySelector('.cm-editor');
  const root = canvasElement.querySelector('[role="grid"]');
  if (!editor || !root) {
    return Number.NaN;
  }
  const { width, height } = root.getBoundingClientRect();
  return parseFloat(getComputedStyle(editor).fontSize) / Math.min(width / 2560, height / 1440);
};

const overflows = (cell: HTMLElement): boolean => {
  const scroller = cell.querySelector('.cm-scroller');
  return !!scroller && scroller.scrollHeight > scroller.clientHeight + 1;
};

export const AutoSizeTest: Story = {
  args: { content: CROWDED, minFontSize: 24 },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const [crowded, short] = cells(canvasElement);
    // 1. Text with room to spare is drawn at the theme's size for body text.
    await waitFor(() => expect(textSize(canvasElement, short)).toBeCloseTo(64, 0));
    // 2. Text that would overflow is made smaller, but never smaller than the least size.
    await waitFor(() => expect(textSize(canvasElement, crowded)).toBeLessThan(63));
    await expect(textSize(canvasElement, crowded)).toBeGreaterThan(23);
    // 3. It then fits, unless it is already as small as it may be made.
    await expect(overflows(crowded) && textSize(canvasElement, crowded) > 25).toBe(false);
  },
};

export const AutoSizeOffTest: Story = {
  args: { content: CROWDED, autoSize: false },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const [crowded] = cells(canvasElement);
    // 1. With the option off the text keeps the theme's size, and the cell scrolls what does not fit.
    await waitFor(() => expect(textSize(canvasElement, crowded)).toBeCloseTo(64, 0));
    await expect(overflows(crowded)).toBe(true);
  },
};

export const RoleTest: Story = {
  args: {
    content: lines(
      '<Grid rows="auto 1fr auto">',
      '<Cell role="header">',
      'Title',
      '</Cell>',
      '<Cell>',
      'Body',
      '</Cell>',
      '<Cell role="footer">',
      'Foot',
      '</Cell>',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    const [header, content, footer] = cells(canvasElement);
    // 1. Each cell's text takes the theme's size for its role; a cell that states none is body text.
    await waitFor(() => expect(textSize(canvasElement, header)).toBeCloseTo(100, 0));
    await expect(textSize(canvasElement, content)).toBeCloseTo(64, 0);
    await expect(textSize(canvasElement, footer)).toBeCloseTo(36, 0);
  },
};

export const AlignTest: Story = {
  args: { content: TWO_CELLS },
  play: async ({ canvasElement }) => {
    const document = canvasElement.ownerDocument;
    const body = within(document.body);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const second = cells(canvasElement)[1];
    // 1. The grid's own toolbar has no alignment; the one over a cell being edited does, and starts at the edge.
    await expect(within(canvasElement).queryByTestId('grid-editor.align.start')).toBeNull();
    await userEvent.click(second.querySelector('.cm-content') ?? second);
    await waitFor(() => expect(body.getByTestId('grid-editor.align.start')).toHaveAttribute('aria-checked', 'true'));
    // 2. "Align right" writes the attribute and moves the text, and the caret stays in the cell.
    await userEvent.click(await body.findByTestId('grid-editor.align.end'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Cell align="end">'));
    await expect(getComputedStyle(cells(canvasElement)[1]).textAlign).toBe('end');
    await expect(getComputedStyle(cells(canvasElement)[0]).textAlign).not.toBe('end');
    await waitFor(() => expect(body.getByTestId('grid-editor.align.end')).toHaveAttribute('aria-checked', 'true'));
    await expect(second.contains(document.activeElement) && document.activeElement !== second).toBe(true);
    // 3. "Align left" is the default, so it takes the attribute off.
    await userEvent.click(await body.findByTestId('grid-editor.align.start'));
    await waitFor(() => expect(canvasElement.textContent).not.toContain('align='));
  },
};

export const ImageFitTest: Story = {
  args: {
    content: lines('<Grid>', '<Cell>', `![${SUITE[0].label}](${SUITE[0].image})`, '</Cell>', '</Grid>'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const image = () => canvas.getByRole('img', { name: SUITE[0].label });
    // 1. An image shows whole until its cell says otherwise.
    await waitFor(() => expect(getComputedStyle(image()).objectFit).toBe('contain'));
    // 2. "Fill the cell" writes `fit` on the cell and crops the image to it.
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await userEvent.click(await canvas.findByTestId('grid-editor.image-fit'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Cell fit="cover">'));
    await expect(getComputedStyle(image()).objectFit).toBe('cover');
    // 3. The same button then offers the other fit.
    await userEvent.click(await canvas.findByTestId('grid-editor.image-fit'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Cell fit="contain">'));
    await expect(getComputedStyle(image()).objectFit).toBe('contain');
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

export const FloatingToolbarTest: Story = {
  args: { content: TWO_CELLS },
  play: async ({ canvasElement }) => {
    const document = canvasElement.ownerDocument;
    const body = within(document.body);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    const [first, second] = cells(canvasElement);
    // 1. No editor toolbar while a cell is only selected.
    first.focus();
    await waitFor(() => expect(first.getAttribute('aria-selected')).toBe('true'));
    await expect(body.queryByTestId('editor.floating-toolbar')).toBeNull();
    // 2. Enter goes into the cell's editor, and its toolbar stands above the cell.
    await userEvent.keyboard('{Enter}');
    const toolbar = await body.findByTestId('editor.floating-toolbar');
    await waitFor(() =>
      expect(toolbar.getBoundingClientRect().bottom).toBeLessThanOrEqual(first.getBoundingClientRect().top + 1),
    );
    // A slide draws no checkboxes, and a cell is no place for a table.
    await expect(within(toolbar).getByRole('radio', { name: 'Bullet list' })).toBeVisible();
    await expect(within(toolbar).queryByRole('radio', { name: 'Task list' })).toBeNull();
    await expect(within(toolbar).getByRole('radio', { name: 'Block quote' })).toBeVisible();
    await expect(within(toolbar).queryByRole('radio', { name: 'Create table' })).toBeNull();
    // 3. A press on it formats the cell's text, and the caret stays in the cell.
    await userEvent.click(await within(toolbar).findByTestId('editor.toolbar.strong'));
    await waitFor(() => expect(canvasElement.textContent).toContain('**'));
    await expect(first.contains(document.activeElement) && document.activeElement !== first).toBe(true);
    // 4. One toolbar at a time: it follows the caret to another cell.
    await userEvent.click(second.querySelector('.cm-content') ?? second);
    await waitFor(() => expect(body.getAllByTestId('editor.floating-toolbar')).toHaveLength(1));
    await waitFor(() =>
      expect(body.getByTestId('editor.floating-toolbar').getBoundingClientRect().left).toBeGreaterThanOrEqual(
        second.getBoundingClientRect().left - 1,
      ),
    );
    // 5. Escape returns to the cell, and the toolbar goes.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(second));
    await waitFor(() => expect(body.queryByTestId('editor.floating-toolbar')).toBeNull());
  },
};

const THREE_CELLS = lines(
  '<Grid cols="3">',
  ...['A', 'B', 'C'].flatMap((text) => ['<Cell>', text, '</Cell>']),
  '</Grid>',
);

export const MultiSelectTest: Story = {
  args: { content: THREE_CELLS },
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const active = () => canvasElement.ownerDocument.activeElement;
    const selected = () => [...cells(canvasElement)].map((cell) => cell.getAttribute('aria-selected') === 'true');
    const shiftClick = async (index: number) => {
      await user.keyboard('{Shift>}');
      await user.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[index] });
      await user.keyboard('{/Shift}');
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 1. A click selects one cell; with Shift held it adds another, and focus goes to that cell, not into its text.
    await user.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await waitFor(() => expect(selected()).toEqual([true, false, false]));
    await shiftClick(2);
    await waitFor(() => expect(selected()).toEqual([true, false, true]));
    await expect(active()).toBe(cells(canvasElement)[2]);
    // 2. An edit of a cell is made to each of them, as one step to undo, and they stay selected.
    await user.click(await canvas.findByTestId('grid-editor.fit-column'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="auto 1fr auto">'));
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(canvasElement.textContent).toContain('<Grid cols="3">'));
    await expect(selected()).toEqual([true, false, true]);
    // 3. A split is of one cell at a time.
    await expect(await canvas.findByTestId('grid-editor.split-columns')).toBeDisabled();
    // 4. The same click on a selected cell takes it out, and focus goes to one still selected.
    await shiftClick(2);
    await waitFor(() => expect(selected()).toEqual([true, false, false]));
    await expect(active()).toBe(cells(canvasElement)[0]);
    await expect(await canvas.findByTestId('grid-editor.split-columns')).toBeEnabled();
    // 5. On a cell, Ctrl-A selects every cell and Escape leaves the one with focus.
    await user.keyboard('{Control>}a{/Control}');
    await waitFor(() => expect(selected()).toEqual([true, true, true]));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(selected()).toEqual([true, false, false]));
    // 6. "Remove cell" takes out every selected cell, and their columns with them.
    await shiftClick(1);
    await waitFor(() => expect(selected()).toEqual([true, true, false]));
    await user.click(await canvas.findByTestId('grid-editor.remove-cell'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    await expect(cells(canvasElement)[0].textContent).toContain('C');
    await expect(selected()).toEqual([true]);
    // 7. One undo brings both back, selected as they were.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(selected()).toEqual([true, true, false]));
  },
};

/** Where each run of text in the grid's cells is drawn, by the text, read under `selector` in each cell. */
const textBoxes = (canvasElement: HTMLElement, selector: string): Map<string, number[]> => {
  const boxes = new Map<string, number[]>();
  for (const cell of cells(canvasElement)) {
    const root = cell.querySelector(selector);
    if (!root) {
      continue;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim() ?? '';
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const { left, top, width, height } = range.getBoundingClientRect();
      if (text.length > 1 && width > 0) {
        boxes.set(text, [left, top, width, height]);
      }
    }
  }
  return boxes;
};

export const PreviewTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const content = await canvas.findByTestId('grid-editor.content');
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(8));
    await userEvent.pointer({ keys: '[MouseLeft]', target: cells(canvasElement)[0] });
    await waitFor(() => expect(canvas.getByTestId('grid-editor.remove-cell')).toBeEnabled());
    const boxes = () =>
      [...cells(canvasElement)].map((cell) => {
        const { left, top, width, height } = cell.getBoundingClientRect();
        return [left, top, width, height];
      });
    const edited = boxes();
    const editedTitle = textBoxes(canvasElement, '.cm-content').get('Quarterly review');
    // The lines are frames over the cells, which have no border of their own: the selected cell's frame is marked.
    const frames = () => canvas.queryAllByTestId('grid-editor.frame');
    await expect(frames()).toHaveLength(8);
    await expect(frames().filter((frame) => frame.hasAttribute('data-selected'))).toHaveLength(1);
    await expect(getComputedStyle(cells(canvasElement)[0]).borderTopWidth).toBe('0px');
    // 1. The toggle draws each cell as the slide presents it, and no cell moves or changes size.
    await userEvent.click(await canvas.findByTestId('grid-editor.preview'));
    await waitFor(() => expect(content.querySelectorAll('[data-slide-fragment]')).toHaveLength(7));
    await expect(boxes()).toEqual(edited);
    const [title] = content.querySelectorAll<HTMLElement>('[data-slide-fragment]');
    await expect(within(title).getByText('Quarterly review')).toBeVisible();
    // The editor sets the slide's own type, so the title's text stands where it stood, at the size it was.
    const presentedTitle = textBoxes(canvasElement, '[data-slide-fragment]').get('Quarterly review');
    presentedTitle?.forEach((value, index) => expect(Math.abs(value - (editedTitle?.[index] ?? 0))).toBeLessThan(1));
    await expect(content.querySelector('.cm-editor')).not.toBeVisible();
    // 2. What the editor shows as markup is drawn: the counter is a number's place, not its tag.
    await expect(content.querySelector('[data-slide-counter="current"]')).not.toBeNull();
    // 3. There is nothing to edit: no line, no handle, no selection, and the toolbar's edits are off.
    await expect(frames()).toHaveLength(0);
    await expect(canvas.queryAllByTestId('grid-editor.handle.cols')).toHaveLength(0);
    await expect([...cells(canvasElement)].some((cell) => cell.getAttribute('aria-selected') === 'true')).toBe(false);
    await expect(canvas.getByTestId('grid-editor.preview')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByTestId('grid-editor.remove-cell')).toBeDisabled();
    await expect(canvas.getByTestId('grid-editor.split-columns')).toBeDisabled();
    // 4. The same toggle brings the editors back where they were, with the cell that was selected.
    await userEvent.click(canvas.getByTestId('grid-editor.preview'));
    await waitFor(() => expect(content.querySelector('[data-slide-fragment]')).toBeNull());
    await expect(boxes()).toEqual(edited);
    await expect(frames()).toHaveLength(8);
    await expect(cells(canvasElement)[0].getAttribute('aria-selected')).toBe('true');
  },
};

/** A heading over a list in each column: the blocks of a cell stand the same distance apart edited and presented. */
export const PresentedTextTest: Story = {
  args: Columns.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(7));
    const texts = ['Quarterly review', 'Now', 'Pricing', 'Next', 'Two launches', 'Later', 'New regions', 'DXOS'];
    await waitFor(() =>
      expect([...textBoxes(canvasElement, '.cm-content').keys()]).toEqual(expect.arrayContaining(texts)),
    );
    const edited = textBoxes(canvasElement, '.cm-content');
    // 1. Presented, every heading and every list item is drawn where the editor drew it, at the same size.
    await userEvent.click(await canvas.findByTestId('grid-editor.preview'));
    await waitFor(() =>
      expect(textBoxes(canvasElement, '[data-slide-fragment]').size).toBeGreaterThanOrEqual(texts.length),
    );
    const presented = textBoxes(canvasElement, '[data-slide-fragment]');
    for (const text of texts) {
      const [was, now] = [edited.get(text) ?? [], presented.get(text) ?? []];
      await expect(now).toHaveLength(4);
      now.forEach((value, index) => expect(Math.abs(value - was[index]), text).toBeLessThan(1));
    }
  },
};
