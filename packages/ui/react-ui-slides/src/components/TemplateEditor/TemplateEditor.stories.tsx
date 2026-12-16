//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { type Placement, REM_SIZE, addGridCell, formatGridTracks, gridCellKey } from '@dxos/react-ui-grid-layout';
import { translations as gridLayoutTranslations } from '@dxos/react-ui-grid-layout/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type Template, makeTemplate, templateCellRole, templateToHtml } from '../../template/index.ts';
import { useSplit } from '../../testing/TestContainer.tsx';
import { TemplateEditor } from './index.ts';

type StoryProps = {
  /** The template the story starts from. */
  template: Template;
};

/** The template beside what it is: its tracks, its cells, and the same layout written as Tailwind markup. */
const DefaultStory = ({ template }: StoryProps) => {
  const split = useSplit();
  const [value, setValue] = useState(template);
  const [writes, setWrites] = useState(0);
  useLayoutEffect(() => setValue(template), [template]);
  const handleChange = (template: Template) => {
    setValue(template);
    setWrites((writes) => writes + 1);
  };

  return (
    <Splitter.Root {...split} orientation='horizontal' resizable classNames='size-full'>
      <Splitter.Panel position='start'>
        <TemplateEditor.Root value={value} onChange={handleChange}>
          <Panel.Root>
            <Panel.Header>
              <TemplateEditor.Toolbar />
            </Panel.Header>
            <Panel.Body>
              <TemplateEditor.Content />
            </Panel.Body>
          </Panel.Root>
        </TemplateEditor.Root>
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <Panel.Root>
          <Panel.Body>
            <dl className='size-full overflow-auto p-4 font-mono text-xs'>
              <dt className='text-fg-subtle'>size</dt>
              <dd data-testid='template-editor.story.size'>
                {value.width} × {value.height}
              </dd>
              <dt className='mt-2 text-fg-subtle'>unit</dt>
              <dd data-testid='template-editor.story.unit'>{value.unit ?? 1}</dd>
              <dt className='mt-2 text-fg-subtle'>writes</dt>
              <dd data-testid='template-editor.story.writes'>{writes}</dd>
              <dt className='mt-2 text-fg-subtle'>cols</dt>
              <dd data-testid='template-editor.story.cols'>{formatGridTracks(value.cols)}</dd>
              <dt className='mt-2 text-fg-subtle'>rows</dt>
              <dd data-testid='template-editor.story.rows'>{formatGridTracks(value.rows)}</dd>
              <dt className='mt-2 text-fg-subtle'>cells</dt>
              {value.cells.map((cell) => (
                <dd key={cell.id}>
                  {gridCellKey(cell)} ({templateCellRole(value, cell)}): col {cell.col}, row {cell.row}, {cell.colSpan}{' '}
                  × {cell.rowSpan}
                  {cell.align && `, ${cell.align} down`}
                  {cell.justify && `, ${cell.justify} across`}
                </dd>
              ))}
              <dt className='mt-2 text-fg-subtle'>tailwind</dt>
              <dd>
                <pre data-testid='template-editor.story.html' className='whitespace-pre-wrap'>
                  {templateToHtml(value)}
                </pre>
              </dd>
            </dl>
          </Panel.Body>
        </Panel.Root>
      </Splitter.Panel>
    </Splitter.Root>
  );
};

const withCells = (template: Template, ...cells: (Placement & { name: string })[]): Template =>
  cells.reduce((template, { name, ...placement }) => addGridCell(template, placement, name).grid, template);

/** A gutter each side of a 3 × 2 main grid, with a header row above it and a footer row below. */
const PAGE = makeTemplate();

/** The page with a title over the main grid, a body two columns wide, an aside, and a footer; one track left free. */
const LAID_OUT = withCells(
  PAGE,
  { name: 'title', col: 1, row: 0, colSpan: 3, rowSpan: 1 },
  { name: 'body', col: 1, row: 1, colSpan: 2, rowSpan: 2 },
  { name: 'aside', col: 3, row: 1, colSpan: 1, rowSpan: 1 },
  { name: 'footer', col: 1, row: 3, colSpan: 3, rowSpan: 1 },
);

const meta = {
  title: 'ui/react-ui-slides/TemplateEditor',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...gridLayoutTranslations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A slide's page: gutters, a header row, a 3 × 2 main grid and a footer row, with cells laid on the tracks.
 *
 * Test:
 * 1. The page is 16:9 on the darker surround, with a ruler above it and one to its left naming every track's size.
 * 2. Drag the dashed guide after the first main column left until that column is half the next: the guide takes
 *    that line, and the rulers and the tracks on the right read `0.5fr 1fr 1fr`. Drag it back: `1fr 1fr 1fr` again.
 * 3. Drag the same guide anywhere else: it moves a rem at a time, and its column is named in rem. The other two
 *    stay `1fr` and give way together.
 * 4. Drag the left gutter's guide to widen the gutter, then drag the right gutter's guide towards the same width:
 *    it takes the mirror of the left one, and the two gutters read the same number of rem; the main columns stay
 *    shares.
 * 5. Click a column in the top ruler, then Shift-click the other two: all take the orange border and a band across
 *    the page. Press "Distribute evenly": they are `1fr 1fr 1fr` again. Do the same with the header and footer rows.
 * 6. Drag across the free track under "Aside": a dashed box follows the tracks under the pointer, and letting go
 *    leaves a cell there. Drag across tracks a cell already covers: the box turns red and nothing is added.
 * 7. Drag "Aside" down: it moves a whole track at a time and stops at a track another cell covers.
 * 8. Click a cell: handles appear on its edges and corners. Drag one: the edge takes the guide nearest the pointer.
 * 9. With a cell selected press the arrow keys to move it a track, and Delete to remove it. Nothing in a cell can
 *    be typed into.
 * 10. Open "Columns of the main grid" and choose 5: the main grid has five even columns and the title and footer
 *    still span it; the gutters keep their width.
 * 11. Press "Undo" (or Cmd/Ctrl-Z) repeatedly: each step comes back in turn, a whole drag as one step.
 * 12. Tab to a guide (it shows) and press the arrow keys: it moves a rem a press, ten with Shift.
 * 13. Start dragging a guide and press Escape: the guide goes back, and "writes" on the right does not change. A
 *     drag that is let go adds one to it, however far it went.
 * 14. Double-click a cell and type a name: it is kept in lower case with hyphens, and the markup names the cell.
 * 15. Select a cell and use the three menus before the bin to set its content down and across it and to say what
 *     it holds; the markup on the right takes the classes.
 * 16. Open "Page": take the left gutter away and the cells stand a column earlier. Open "Page size" and pick 4:3.
 * 17. Open "Unit guides are put on" and pick 2rem: a dragged guide now stops every two rem.
 * 18. Select "Body" and press "Divide the cell with a grid": the editor shows that cell's grid alone, two even
 *     columns, and the line under it reads "Grid / body". Every edit above now acts on this grid. Press Escape
 *     (twice if something is selected) to go back: the cell shows its grid in small. Double-click it to go in again.
 */
export const Default: Story = {
  args: { template: LAID_OUT },
};

/** The page with no cells: every track is free to draw on. */
export const Blank: Story = {
  args: { template: PAGE },
};

/** A page with no gutters, header or footer: the main grid is the whole page. */
export const MainOnly: Story = {
  args: { template: makeTemplate({ cols: 4, rows: 3, gutter: 0, header: 0, footer: 0 }) },
};

const EVEN_COLS = '10rem 1fr 1fr 1fr 10rem';
const EVEN_ROWS = '15rem 1fr 1fr 8rem';

/**
 * The columns after the guide between the first two main ones is dragged `NUDGE` canvas pixels left, onto the grid:
 * the first main column is 39rem, and the other two share what it leaves.
 */
const NUDGE = 120;
const NUDGED_COLS = '10rem 39rem 1fr 1fr 10rem';

/** The columns where the first main one is half the next. */
const HALF_COLS = '10rem 0.5fr 1fr 1fr 10rem';

const query = (canvasElement: HTMLElement, testId: string) => [
  ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];

const cells = (canvasElement: HTMLElement) => query(canvasElement, 'grid-editor.cell');

const placements = (canvasElement: HTMLElement) => cells(canvasElement).map((cell) => cell.dataset.placement);

const text = (canvasElement: HTMLElement, testId: string) => query(canvasElement, testId)[0]?.textContent;

const center = (element: HTMLElement) => {
  const box = element.getBoundingClientRect();
  return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
};

/** The middle of the track at `col` and `row`, read from the rulers. */
const trackCenter = (canvasElement: HTMLElement, col: number, row: number) => ({
  clientX: center(query(canvasElement, 'grid-editor.track.cols')[col]).clientX,
  clientY: center(query(canvasElement, 'grid-editor.track.rows')[row]).clientY,
});

type Point = { clientX: number; clientY: number };

const required = <T,>(value: T | undefined): T => {
  if (value === undefined) {
    throw new Error('Not found');
  }
  return value;
};

/** Presses on `element` at `from`, or at its middle, moves through each of `via`, and lets go at `to`. */
const drag = async (
  element: HTMLElement,
  to: Partial<Point>,
  from: Point = center(element),
  via: Partial<Point>[] = [],
) => {
  const pointer = { pointerId: 1, button: 0 };
  await fireEvent.pointerDown(element, { ...pointer, ...from });
  for (const point of [...via, to]) {
    await fireEvent.pointerMove(element, { ...pointer, ...from, ...point });
  }
  await fireEvent.pointerUp(element, { ...pointer, ...from, ...to });
};

const guide = (canvasElement: HTMLElement, axis: 'cols' | 'rows', index: number) =>
  query(canvasElement, `grid-editor.guide.${axis}`)[index];

/** How many screen pixels `size` of the page's canvas pixels is, so a drag is the same at any size of the page. */
const onScreen = (canvasElement: HTMLElement, size: number) =>
  (size * query(canvasElement, 'grid-editor.page')[0].getBoundingClientRect().width) / PAGE.width;

export const GuideTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const widths = () =>
      query(canvasElement, 'grid-editor.track.cols').map((track) => track.getBoundingClientRect().width);
    // 1. A guide stands on every line between two tracks: four of columns, three of rows.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    await expect(query(canvasElement, 'grid-editor.guide.rows')).toHaveLength(3);
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
    // 2. Dragged off any line the guide takes the grid. The column before it alone is given a size, in rem; the
    //    other two stay shares and give way together, and the gutters stay.
    const before = widths();
    const from = center(guide(canvasElement, 'cols', 1));
    const distance = onScreen(canvasElement, NUDGE);
    await drag(guide(canvasElement, 'cols', 1), { clientX: from.clientX - distance });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(NUDGED_COLS));
    const after = widths();
    const rem = onScreen(canvasElement, REM_SIZE);
    await expect(Math.abs(after[1] - (before[1] - distance))).toBeLessThan(rem);
    await expect(Math.abs(after[2] - (before[2] + distance / 2))).toBeLessThan(rem);
    await expect(Math.abs(after[3] - (before[3] + distance / 2))).toBeLessThan(rem);
    await expect(Math.abs(after[0] - before[0])).toBeLessThan(0.1);
    await expect(Math.abs(after[4] - before[4])).toBeLessThan(0.1);
    await expect(Math.abs(center(guide(canvasElement, 'cols', 1)).clientX - (from.clientX - distance))).toBeLessThan(
      rem,
    );
    // 3. A guide after a row in rem gives that row a whole number of rem, and the main rows share on.
    const row = center(guide(canvasElement, 'rows', 0));
    await drag(guide(canvasElement, 'rows', 0), { clientY: row.clientY + onScreen(canvasElement, 60) });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('19rem 1fr 1fr 8rem'));
    // 4. A whole drag is one step to undo.
    await userEvent.click(await canvas.findByTestId('grid-editor.undo'));
    await userEvent.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await expect(text(canvasElement, 'template-editor.story.rows')).toBe(EVEN_ROWS);
    await expect(await canvas.findByTestId('grid-editor.undo')).toBeDisabled();
  },
};

export const SnapTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    const page = query(canvasElement, 'grid-editor.page')[0].getBoundingClientRect();
    const middle = center(guide(canvasElement, 'cols', 1)).clientX;
    // 1. Let go near where its column is half the next, the guide takes that line: the column is `0.5fr`.
    const half = page.left + onScreen(canvasElement, 160 + (PAGE.width - 320) / 5);
    await drag(guide(canvasElement, 'cols', 1), { clientX: half + 5 });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(HALF_COLS));
    // A drag is measured from where it began: passing over the grid on the way leaves nothing behind.
    const [start, away] = [center(guide(canvasElement, 'cols', 1)), middle - onScreen(canvasElement, NUDGE)];
    await drag(guide(canvasElement, 'cols', 1), { clientX: middle + 5 }, start, [{ clientX: away }]);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await drag(guide(canvasElement, 'cols', 1), { clientX: half + 5 }, undefined, [{ clientX: away }]);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(HALF_COLS));
    // 2. Let go near where it is as large as the next, it takes that line: the columns are even again.
    await drag(guide(canvasElement, 'cols', 1), { clientX: middle + 5 });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    // 3. Away from any line a gutter's guide takes the grid, and the main columns go on sharing what it leaves.
    const left = center(guide(canvasElement, 'cols', 0)).clientX;
    await drag(guide(canvasElement, 'cols', 0), { clientX: left + onScreen(canvasElement, 100) });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('16rem 1fr 1fr 1fr 10rem'));
    // 4. Let go near the mirror of the other gutter's guide, it takes the mirror: the gutters are the same width.
    const mirror = page.right - (center(guide(canvasElement, 'cols', 0)).clientX - page.left);
    await drag(guide(canvasElement, 'cols', 3), { clientX: mirror + 5 });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('16rem 1fr 1fr 1fr 16rem'));
    // 5. Further from the mirror it takes the grid again, and the gutters differ.
    await drag(guide(canvasElement, 'cols', 3), { clientX: mirror + 30 });
    await waitFor(() =>
      expect(text(canvasElement, 'template-editor.story.cols')).toMatch(/^16rem 1fr 1fr 1fr (?!16rem)[\d.]+rem$/),
    );
  },
};

export const DistributeTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const track = (axis: 'cols' | 'rows', index: number) => query(canvasElement, `grid-editor.track.${axis}`)[index];
    const pressed = (axis: 'cols' | 'rows') =>
      query(canvasElement, `grid-editor.track.${axis}`).flatMap((track, index) =>
        track.getAttribute('aria-pressed') === 'true' ? [index] : [],
      );
    const shiftClick = async (element: HTMLElement) => {
      await user.keyboard('{Shift>}');
      await user.click(element);
      await user.keyboard('{/Shift}');
    };
    // 1. Two main columns made uneven.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    const middle = center(guide(canvasElement, 'cols', 1)).clientX;
    await drag(guide(canvasElement, 'cols', 1), { clientX: middle - onScreen(canvasElement, NUDGE) });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(NUDGED_COLS));
    // 2. One track selected is nothing to distribute; a second, with Shift held, is.
    await user.click(track('cols', 1));
    await waitFor(() => expect(pressed('cols')).toEqual([1]));
    await expect(await canvas.findByTestId('grid-editor.distribute')).toBeDisabled();
    await shiftClick(track('cols', 2));
    await waitFor(() => expect(pressed('cols')).toEqual([1, 2]));
    await user.click(await canvas.findByTestId('grid-editor.distribute'));
    // The two take the same size, on the grid, and the third shares what they leave.
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 45rem 45rem 1fr 10rem'));
    // All three main columns the same size are one share each again.
    await shiftClick(track('cols', 3));
    await waitFor(() => expect(pressed('cols')).toEqual([1, 2, 3]));
    await user.click(await canvas.findByTestId('grid-editor.distribute'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    // 3. Rows too, and tracks that are not next to each other: the header and the footer share their heights.
    await user.click(track('rows', 0));
    await shiftClick(track('rows', 3));
    await waitFor(() => expect(pressed('rows')).toEqual([0, 3]));
    await expect(pressed('cols')).toEqual([]);
    await user.click(await canvas.findByTestId('grid-editor.distribute'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('12rem 1fr 1fr 12rem'));
    // 4. Undo puts the rows back and leaves them selected; Shift-click takes a track out of the selection.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe(EVEN_ROWS));
    await expect(pressed('rows')).toEqual([0, 3]);
    await shiftClick(track('rows', 3));
    await waitFor(() => expect(pressed('rows')).toEqual([0]));
  },
};

export const DrawTest: Story = {
  args: Blank.args,
  play: async ({ canvasElement }) => {
    const page = () => query(canvasElement, 'grid-editor.page')[0];
    const draw = (from: [number, number], to: [number, number]) =>
      drag(page(), trackCenter(canvasElement, ...to), trackCenter(canvasElement, ...from));
    // 1. No cells to start with.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(5));
    await expect(cells(canvasElement)).toHaveLength(0);
    // 2. Dragging across tracks draws a cell over the rectangle of them, selected.
    await draw([1, 1], [2, 2]);
    await waitFor(() => expect(placements(canvasElement)).toEqual(['1 1 2 2']));
    await expect(cells(canvasElement)[0].getAttribute('aria-selected')).toBe('true');
    await expect(text(canvasElement, 'template-editor.story.html')).toContain('col-span-2 row-start-2 row-span-2');
    // 3. Whichever way it is dragged; a cell in the header row is a header.
    await draw([3, 0], [1, 0]);
    await waitFor(() => expect(placements(canvasElement)).toEqual(['1 1 2 2', '1 0 3 1']));
    await expect(cells(canvasElement)[1].dataset.role).toBe('header');
    // 4. The cell is as large as its tracks: its edges are on the guides.
    const [body] = cells(canvasElement).map((cell) => cell.getBoundingClientRect());
    await expect(Math.abs(body.right - center(guide(canvasElement, 'cols', 2)).clientX)).toBeLessThan(1);
    await expect(Math.abs(body.bottom - center(guide(canvasElement, 'rows', 2)).clientY)).toBeLessThan(1);
    // 5. Over tracks a cell already covers nothing is drawn.
    await draw([3, 1], [2, 2]);
    await expect(cells(canvasElement)).toHaveLength(2);
    // 6. A press with no drag draws nothing and selects nothing.
    await drag(page(), {}, trackCenter(canvasElement, 3, 2));
    await waitFor(() =>
      expect(cells(canvasElement).map((cell) => cell.getAttribute('aria-selected'))).toEqual(['false', 'false']),
    );
    // 7. A cell holds nothing to type into.
    const content = query(canvasElement, 'grid-editor.content')[0];
    await expect(content.querySelector('[contenteditable="true"], textarea, input')).toBeNull();
  },
};

export const ArrangeTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const cell = (name: string) => cells(canvasElement).find((cell) => cell.textContent === name);
    const placement = (name: string) => cell(name)?.dataset.placement;
    const handle = (edge: string) =>
      query(canvasElement, 'grid-editor.cell-handle').find((handle) => handle.dataset.edge === edge);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    await expect(placement('aside')).toBe('3 1 1 1');
    // 1. Dragging a cell moves it a whole track at a time, and selects it.
    await drag(required(cell('aside')), trackCenter(canvasElement, 3, 2));
    await waitFor(() => expect(placement('aside')).toBe('3 2 1 1'));
    await expect(cell('aside')?.getAttribute('aria-selected')).toBe('true');
    // 2. Onto tracks another cell covers it does not go.
    await drag(required(cell('aside')), trackCenter(canvasElement, 2, 2));
    await expect(placement('aside')).toBe('3 2 1 1');
    // 3. The one selected cell has a handle on each edge and corner; an edge dragged takes the guide nearest.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.cell-handle')).toHaveLength(8));
    await drag(required(handle('0:-1')), { clientY: center(guide(canvasElement, 'rows', 0)).clientY + 6 });
    await waitFor(() => expect(placement('aside')).toBe('3 1 1 2'));
    // 4. It stops at a cell in its way: the title covers the header row.
    await drag(required(handle('0:-1')), { clientY: center(guide(canvasElement, 'rows', 0)).clientY - 60 });
    await expect(placement('aside')).toBe('3 1 1 2');
    // 5. A corner moves two edges: the body gives up its second column and its second row.
    await drag(required(cell('body')), {});
    await waitFor(() => expect(cell('body')?.getAttribute('aria-selected')).toBe('true'));
    await drag(required(handle('1:1')), {
      clientX: center(guide(canvasElement, 'cols', 1)).clientX + 4,
      clientY: center(guide(canvasElement, 'rows', 1)).clientY - 4,
    });
    await waitFor(() => expect(placement('body')).toBe('1 1 1 1'));
    // 6. The arrow keys move the selected cell a track; Delete removes it.
    required(cell('body')).focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(placement('body')).toBe('2 1 1 1'));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(placement('body')).toBe('2 2 1 1'));
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 7. Ctrl-Z in the page brings it back where it was.
    required(cell('aside')).focus();
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(placement('body')).toBe('2 2 1 1'));
  },
};

export const MainGridTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    // 1. Five columns: the main grid is even, the gutters keep their width, and the title and footer still span it;
    // each new column comes with a cell over the rows between them.
    await userEvent.click(await canvas.findByTestId('grid-editor.columns'));
    await userEvent.click(await body.findByTestId('grid-editor.columns.5'));
    await waitFor(() =>
      expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 1fr 1fr 1fr 1fr 1fr 10rem'),
    );
    await expect(placements(canvasElement)).toEqual(['1 0 5 1', '1 1 2 2', '3 1 1 1', '1 3 5 1', '4 1 1 2', '5 1 1 2']);
    // 2. One row: the body is one row high, and the footer follows the main grid up.
    await userEvent.click(await canvas.findByTestId('grid-editor.rows'));
    await userEvent.click(await body.findByTestId('grid-editor.rows.1'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('15rem 1fr 8rem'));
    await expect(placements(canvasElement)).toEqual(['1 0 5 1', '1 1 2 1', '3 1 1 1', '1 2 5 1', '4 1 1 1', '5 1 1 1']);
    // 3. Two columns: the aside's column is gone, and the aside and the new columns' cells with it.
    await userEvent.click(await canvas.findByTestId('grid-editor.columns'));
    await userEvent.click(await body.findByTestId('grid-editor.columns.2'));
    await waitFor(() => expect(placements(canvasElement)).toEqual(['1 0 2 1', '1 1 2 1', '1 2 2 1']));
  },
};

export const KeyboardTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = userEvent.setup();
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    // 1. A guide says where it stands, in rem, and takes focus.
    const gutter = guide(canvasElement, 'cols', 0);
    await expect(gutter.getAttribute('aria-valuenow')).toBe('10');
    gutter.focus();
    await expect(gutter).toHaveFocus();
    // 2. An arrow key moves it a rem, and ten with Shift held; the other axis's arrows do nothing to it.
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('11rem 1fr 1fr 1fr 10rem'));
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('21rem 1fr 1fr 1fr 10rem'));
    await user.keyboard('{ArrowLeft}{ArrowDown}');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('20rem 1fr 1fr 1fr 10rem'));
    await expect(guide(canvasElement, 'cols', 0).getAttribute('aria-valuenow')).toBe('20');
    // 3. A run of presses on one guide is one step to undo.
    await userEvent.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await expect(await canvas.findByTestId('grid-editor.undo')).toBeDisabled();
  },
};

export const DragTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const writes = () => Number(text(canvasElement, 'template-editor.story.writes'));
    const pointer = { pointerId: 1, button: 0 };
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    const from = center(guide(canvasElement, 'cols', 1));
    const away = { ...from, clientX: from.clientX - onScreen(canvasElement, NUDGE) };
    // 1. A drag shows where the guide is on the way and writes nothing until it is let go; then it writes once.
    await fireEvent.pointerDown(guide(canvasElement, 'cols', 1), { ...pointer, ...from });
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 1), { ...pointer, ...from, clientX: from.clientX - 5 });
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 1), { ...pointer, ...away });
    await waitFor(() =>
      expect(
        query(canvasElement, 'grid-editor.track.cols')
          .map((track) => track.textContent)
          .join(' '),
      ).toBe(NUDGED_COLS),
    );
    await expect(writes()).toBe(0);
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 1), { ...pointer, ...away });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(NUDGED_COLS));
    await expect(writes()).toBe(1);
    // 2. Escape drops a drag: the guide goes back, and letting go afterwards writes nothing.
    const again = center(guide(canvasElement, 'cols', 0));
    const wider = { ...again, clientX: again.clientX + onScreen(canvasElement, 100) };
    await fireEvent.pointerDown(guide(canvasElement, 'cols', 0), { ...pointer, ...again });
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 0), { ...pointer, ...wider });
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')[0].textContent).toBe('16rem'));
    await fireEvent.keyDown(guide(canvasElement, 'cols', 0), { key: 'Escape' });
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')[0].textContent).toBe('10rem'));
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 0), { ...pointer, ...wider });
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 0), { ...pointer, ...wider });
    await expect(query(canvasElement, 'grid-editor.track.cols')[0].textContent).toBe('10rem');
    await expect(writes()).toBe(1);
    // 3. A cell dragged across three tracks is one write as well.
    const aside = cells(canvasElement).find((cell) => cell.dataset.region === 'aside');
    if (!aside) {
      throw new Error('No aside');
    }
    await drag(aside, trackCenter(canvasElement, 3, 2), center(aside), [trackCenter(canvasElement, 3, 2)]);
    await waitFor(() => expect(placements(canvasElement)).toContain('3 2 1 1'));
    await expect(writes()).toBe(2);
  },
};

export const PropertiesTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const region = (name: string) => cells(canvasElement).find((cell) => cell.dataset.region === name);
    const html = () => text(canvasElement, 'template-editor.story.html') ?? '';
    const choose = async (menu: string, item: string) => {
      // What a cell is for is the page's own setting; the rest are the grid editor's.
      const part = menu === 'role' ? 'template-editor' : 'grid-editor';
      await user.click(await canvas.findByTestId(`${part}.${menu}`));
      await user.click(await body.findByTestId(`${part}.${menu}.${item}`));
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    // 1. With no cell selected there is nothing to set.
    await expect(await canvas.findByTestId('grid-editor.align')).toBeDisabled();
    // 2. A selected cell's content is set down and across it, and the markup takes the classes.
    const title = region('title');
    if (!title) {
      throw new Error('No title');
    }
    await drag(title, {});
    await waitFor(() => expect(region('title')?.getAttribute('aria-selected')).toBe('true'));
    await choose('align', 'center');
    await choose('justify', 'end');
    await waitFor(() => expect(html()).toContain('row-start-1 flex flex-col min-w-0 min-h-0 justify-center items-end'));
    // 3. A cell in the header row is a header until it says otherwise.
    await expect(region('title')?.dataset.role).toBe('header');
    await choose('role', 'body');
    await waitFor(() => expect(region('title')?.dataset.role).toBe('body'));
    await choose('role', 'auto');
    await waitFor(() => expect(region('title')?.dataset.role).toBe('header'));
    // 4. A double click names the cell; the name is kept as a marker can carry it, and a name in use is refused.
    await user.dblClick(required(region('title')));
    const name = await canvas.findByTestId('grid-editor.cell-name');
    await user.clear(name);
    await user.type(name, 'Main Heading!{Enter}');
    await waitFor(() => expect(region('main-heading')).toBeDefined());
    await expect(html()).toContain('data-region="main-heading"');
    await user.dblClick(required(region('main-heading')));
    await user.clear(await canvas.findByTestId('grid-editor.cell-name'));
    await user.type(await canvas.findByTestId('grid-editor.cell-name'), 'body{Enter}');
    await waitFor(() => expect(query(canvasElement, 'grid-editor.cell-name')).toHaveLength(0));
    await expect(cells(canvasElement).filter((cell) => cell.dataset.region === 'body')).toHaveLength(1);
    await expect(region('main-heading')).toBeDefined();
  },
};

export const PageTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    // A menu of switches stays open after one is thrown, so it is closed here to leave each step where it began.
    const choose = async (menu: string, item: string) => {
      const trigger = await canvas.findByTestId(`template-editor.${menu}`);
      await user.click(trigger);
      await user.click(await body.findByTestId(item));
      if (trigger.getAttribute('aria-expanded') === 'true') {
        await user.keyboard('{Escape}');
      }
      await waitFor(() => expect(trigger.getAttribute('aria-expanded')).not.toBe('true'));
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    // 1. Without the left gutter every cell stands a column earlier.
    await choose('page-menu', 'template-editor.edge.left');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('1fr 1fr 1fr 10rem'));
    await expect(placements(canvasElement)).toEqual(['0 0 3 1', '0 1 2 2', '2 1 1 1', '0 3 3 1']);
    // 2. Put back, they stand where they did.
    await choose('page-menu', 'template-editor.edge.left');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await expect(placements(canvasElement)).toEqual(['1 0 3 1', '1 1 2 2', '3 1 1 1', '1 3 3 1']);
    // 3. The footer row goes with the cell that stood wholly in it.
    await choose('page-menu', 'template-editor.edge.footer');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('15rem 1fr 1fr'));
    await expect(cells(canvasElement)).toHaveLength(3);
    // 4. The page takes another ratio: its stated tracks keep their sizes and the page is drawn at the new shape.
    await choose('size', 'template-editor.size.4-3');
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.size')).toBe('1920 × 1440'));
    const page = query(canvasElement, 'grid-editor.page')[0].getBoundingClientRect();
    await expect(Math.abs(page.width / page.height - 4 / 3)).toBeLessThan(0.01);
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
  },
};

export const UnitTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const setUnit = async (unit: number) => {
      await user.click(await canvas.findByTestId('template-editor.unit'));
      await user.click(await body.findByTestId(`template-editor.unit.${unit}`));
    };
    await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(4));
    /** The line after the left gutter, in rem from the page's edge. */
    const line = () => Number(guide(canvasElement, 'cols', 0).getAttribute('aria-valuenow'));
    /** Drags the left gutter's guide `distance` canvas pixels along. */
    const dragBy = async (distance: number) => {
      const from = center(guide(canvasElement, 'cols', 0));
      await drag(guide(canvasElement, 'cols', 0), { clientX: from.clientX + onScreen(canvasElement, distance) });
    };
    // 1. With no unit stated a guide after a track in rem stops every rem: from 160 pixels across to 197, 12rem.
    await dragBy(37);
    await waitFor(() => expect(line()).toBe(12));
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe('12rem 1fr 1fr 1fr 10rem');
    // 2. Every two rem: from 192 to 214, where the nearest line is 224 and a rem apart it would be 208.
    await setUnit(2);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.unit')).toBe('2'));
    await dragBy(22);
    await waitFor(() => expect(line()).toBe(14));
    // 3. Every half rem: from 224 to 200, half a rem past 12, which a rem apart would be 13.
    await setUnit(0.5);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.unit')).toBe('0.5'));
    await dragBy(-24);
    await waitFor(() => expect(line()).toBe(12.5));
    // 4. The unit is part of the page: undoing takes it back with the guides.
    await setUnit(1);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.unit')).toBe('1'));
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.unit')).toBe('0.5'));
  },
};

export const NestTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const region = (key: string) => cells(canvasElement).find((cell) => cell.dataset.region === key);
    const depth = () => query(canvasElement, 'grid-editor.path')[0]?.dataset.depth;
    const html = () => text(canvasElement, 'template-editor.story.html') ?? '';
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    await expect(depth()).toBe('0');
    // 1. A cell given a grid is edited at once: its two even columns are the whole of what is shown.
    await drag(required(region('body')), {});
    await waitFor(() => expect(region('body')?.getAttribute('aria-selected')).toBe('true'));
    await user.click(await canvas.findByTestId('grid-editor.nest'));
    await waitFor(() => expect(depth()).toBe('1'));
    await expect(text(canvasElement, 'grid-editor.path')).toBe('Grid / body');
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(2));
    await expect(cells(canvasElement)).toHaveLength(0);
    // The page around it is as it was.
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
    // 2. Every edit acts on the grid being edited: a third column, which comes with a cell, and a cell drawn over the
    // first.
    await user.click(await canvas.findByTestId('grid-editor.columns'));
    await user.click(await within(canvasElement.ownerDocument.body).findByTestId('grid-editor.columns.3'));
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(3));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(1));
    const filled = cells(canvasElement)[0].dataset.cell;
    const surface = query(canvasElement, 'grid-editor.page')[0];
    const from = trackCenter(canvasElement, 0, 0);
    await drag(surface, { clientX: from.clientX + 12 }, from);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    // The cell is told apart from every cell of the page, and the markup holds the grid in the cell that has it.
    const drawn = required(cells(canvasElement).find((cell) => cell.dataset.cell !== filled)?.dataset.cell);
    await expect(['cell-1', 'cell-2', 'cell-3', 'cell-4']).not.toContain(drawn);
    await expect(html()).toContain(`data-region="${drawn}"`);
    await expect(html()).not.toContain('data-region="body"');
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
    // 3. Escape drops the selection, then goes back to the page, where the cell shows its grid.
    const content = query(canvasElement, 'grid-editor.content')[0];
    cells(canvasElement)[0].focus();
    await fireEvent.keyDown(content, { key: 'Escape' });
    await fireEvent.keyDown(content, { key: 'Escape' });
    await waitFor(() => expect(depth()).toBe('0'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    await expect(region('body')?.dataset.nested).toBe('true');
    await expect(region('body')?.querySelectorAll('[data-testid="grid-editor.nested"]')).toHaveLength(1);
    // 4. A double click on a cell that holds a grid goes in; it is not a way to name it.
    await user.dblClick(required(region('body')));
    await waitFor(() => expect(depth()).toBe('1'));
    await expect(query(canvasElement, 'grid-editor.cell-name')).toHaveLength(0);
    await user.click(await canvas.findByTestId('grid-editor.leave'));
    await waitFor(() => expect(depth()).toBe('0'));
    // 5. Taking the grid away makes the cell a region again.
    await waitFor(() => expect(region('body')?.getAttribute('aria-selected')).toBe('true'));
    await user.click(await canvas.findByTestId('grid-editor.unnest'));
    await waitFor(() => expect(region('body')?.dataset.nested).toBeUndefined());
    await expect(html()).toContain('data-region="body"');
    // 6. Each of those was a step: undoing them all leaves the page it began as.
    for (const _ of [1, 2, 3, 4]) {
      await user.click(await canvas.findByTestId('grid-editor.undo'));
    }
    await waitFor(() => expect(html()).not.toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'));
    await expect(await canvas.findByTestId('grid-editor.undo')).toBeDisabled();
  },
};
