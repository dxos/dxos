//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type GridPlacement, serializeGrid } from '../../markdown/index.ts';
import { useSplit } from '../../testing/TestContainer.tsx';
import { TemplateEditor } from './index.ts';
import { REM_SIZE } from './layout.ts';
import {
  type Template,
  addTemplateCell,
  formatTemplateTracks,
  makeTemplate,
  templateCellRole,
  templateToGrid,
} from './template.ts';

type StoryProps = {
  /** The template the story starts from. */
  template: Template;
};

/** The template beside what it is: its tracks, its cells, and the `<Grid>` a slide laid out on it is written with. */
const DefaultStory = ({ template }: StoryProps) => {
  const split = useSplit();
  const [value, setValue] = useState(template);
  useLayoutEffect(() => setValue(template), [template]);

  return (
    <Splitter.Root {...split} orientation='horizontal' resizable classNames='size-full'>
      <Splitter.Panel position='start'>
        <TemplateEditor.Root value={value} onChange={setValue}>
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
              <dt className='text-fg-subtle'>cols</dt>
              <dd data-testid='template-editor.story.cols'>{formatTemplateTracks(value.cols)}</dd>
              <dt className='mt-2 text-fg-subtle'>rows</dt>
              <dd data-testid='template-editor.story.rows'>{formatTemplateTracks(value.rows)}</dd>
              <dt className='mt-2 text-fg-subtle'>cells</dt>
              {value.cells.map((cell) => (
                <dd key={cell.id}>
                  {cell.name ?? cell.id} ({templateCellRole(value, cell)}): col {cell.col}, row {cell.row},{' '}
                  {cell.colSpan} × {cell.rowSpan}
                </dd>
              ))}
              <dt className='mt-2 text-fg-subtle'>grid</dt>
              <dd>
                <pre data-testid='template-editor.story.grid' className='whitespace-pre-wrap'>
                  {serializeGrid(templateToGrid(value))}
                </pre>
              </dd>
            </dl>
          </Panel.Body>
        </Panel.Root>
      </Splitter.Panel>
    </Splitter.Root>
  );
};

const withCells = (template: Template, ...cells: (GridPlacement & { name: string })[]): Template =>
  cells.reduce((template, { name, ...placement }) => addTemplateCell(template, placement, name).template, template);

/** A gutter each side of a 3 × 2 main grid, with a header row above it and a footer row below. */
const PAGE = makeTemplate();

/** The page with a title over the main grid, a body two columns wide, an aside, and a footer; one track left free. */
const LAID_OUT = withCells(
  PAGE,
  { name: 'Title', col: 1, row: 0, colSpan: 3, rowSpan: 1 },
  { name: 'Body', col: 1, row: 1, colSpan: 2, rowSpan: 2 },
  { name: 'Aside', col: 3, row: 1, colSpan: 1, rowSpan: 1 },
  { name: 'Footer', col: 1, row: 3, colSpan: 3, rowSpan: 1 },
);

const meta = {
  title: 'ui/react-ui-slides/TemplateEditor',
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
 * A slide's page: gutters, a header row, a 3 × 2 main grid and a footer row, with cells laid on the tracks.
 *
 * Test:
 * 1. The page is 16:9 on the darker surround, with a ruler above it and one to its left naming every track's size.
 * 2. Drag the dashed guide between two main columns a third of the way across them: it takes the third, and the
 *    rulers and the tracks on the right read `2fr 4fr 3fr`. Drag it back near the middle: `1fr 1fr 1fr` again.
 * 3. Drag the same guide anywhere else: it moves a rem at a time, and the main columns, no longer whole shares of
 *    each other, are all named in rem.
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

/** The columns after the guide between the first two main ones is dragged `NUDGE` canvas pixels left, onto the grid. */
const NUDGE = 120;
const NUDGED_COLS = '10rem 39rem 54rem 47rem 10rem';

const query = (canvasElement: HTMLElement, testId: string) => [
  ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];

const cells = (canvasElement: HTMLElement) => query(canvasElement, 'template-editor.cell');

const placements = (canvasElement: HTMLElement) => cells(canvasElement).map((cell) => cell.dataset.placement);

const text = (canvasElement: HTMLElement, testId: string) => query(canvasElement, testId)[0]?.textContent;

const center = (element: HTMLElement) => {
  const box = element.getBoundingClientRect();
  return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
};

/** The middle of the track at `col` and `row`, read from the rulers. */
const trackCenter = (canvasElement: HTMLElement, col: number, row: number) => ({
  clientX: center(query(canvasElement, 'template-editor.track.cols')[col]).clientX,
  clientY: center(query(canvasElement, 'template-editor.track.rows')[row]).clientY,
});

type Point = { clientX: number; clientY: number };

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
  query(canvasElement, `template-editor.guide.${axis}`)[index];

/** How many screen pixels `size` of the page's canvas pixels is, so a drag is the same at any size of the page. */
const onScreen = (canvasElement: HTMLElement, size: number) =>
  (size * query(canvasElement, 'template-editor.page')[0].getBoundingClientRect().width) / PAGE.width;

export const GuideTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const widths = () =>
      query(canvasElement, 'template-editor.track.cols').map((track) => track.getBoundingClientRect().width);
    // 1. A guide stands on every line between two tracks: four of columns, three of rows.
    await waitFor(() => expect(query(canvasElement, 'template-editor.guide.cols')).toHaveLength(4));
    await expect(query(canvasElement, 'template-editor.guide.rows')).toHaveLength(3);
    await expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS);
    // 2. Dragged off any line the guide takes the grid, and the main columns, no whole shares now, are in rem.
    const before = widths();
    const from = center(guide(canvasElement, 'cols', 1));
    const distance = onScreen(canvasElement, NUDGE);
    await drag(guide(canvasElement, 'cols', 1), { clientX: from.clientX - distance });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(NUDGED_COLS));
    const after = widths();
    const rem = onScreen(canvasElement, REM_SIZE);
    await expect(Math.abs(after[1] - (before[1] - distance))).toBeLessThan(rem);
    await expect(Math.abs(after[2] - (before[2] + distance))).toBeLessThan(rem);
    await expect(Math.abs(after[0] - before[0])).toBeLessThan(0.1);
    await expect(Math.abs(after[4] - before[4])).toBeLessThan(0.1);
    await expect(Math.abs(center(guide(canvasElement, 'cols', 1)).clientX - (from.clientX - distance))).toBeLessThan(
      rem,
    );
    // 3. A row's guide moves the same way: the header row takes a whole number of rem, and the main rows share on.
    const row = center(guide(canvasElement, 'rows', 0));
    await drag(guide(canvasElement, 'rows', 0), { clientY: row.clientY + onScreen(canvasElement, 60) });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('19rem 1fr 1fr 8rem'));
    // 4. A whole drag is one step to undo.
    await userEvent.click(await canvas.findByTestId('template-editor.undo'));
    await userEvent.click(await canvas.findByTestId('template-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await expect(text(canvasElement, 'template-editor.story.rows')).toBe(EVEN_ROWS);
    await expect(await canvas.findByTestId('template-editor.undo')).toBeDisabled();
  },
};

export const SnapTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(query(canvasElement, 'template-editor.guide.cols')).toHaveLength(4));
    const page = query(canvasElement, 'template-editor.page')[0].getBoundingClientRect();
    const middle = center(guide(canvasElement, 'cols', 1)).clientX;
    // 1. Let go near a third of its two columns, the guide takes the third, which whole shares still say.
    const third = page.left + onScreen(canvasElement, 160 + ((PAGE.width - 320) * 2) / 9);
    await drag(guide(canvasElement, 'cols', 1), { clientX: third + 5 });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 2fr 4fr 3fr 10rem'));
    // A drag is measured from where it began: passing over the grid on the way leaves no rem behind.
    const [start, away] = [center(guide(canvasElement, 'cols', 1)), middle - onScreen(canvasElement, NUDGE)];
    await drag(guide(canvasElement, 'cols', 1), { clientX: middle + 5 }, start, [{ clientX: away }]);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    await drag(guide(canvasElement, 'cols', 1), { clientX: third + 5 }, undefined, [{ clientX: away }]);
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 2fr 4fr 3fr 10rem'));
    // 2. Let go near the middle of its two columns, it takes the middle: the columns are even again.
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
    const track = (axis: 'cols' | 'rows', index: number) =>
      query(canvasElement, `template-editor.track.${axis}`)[index];
    const pressed = (axis: 'cols' | 'rows') =>
      query(canvasElement, `template-editor.track.${axis}`).flatMap((track, index) =>
        track.getAttribute('aria-pressed') === 'true' ? [index] : [],
      );
    const shiftClick = async (element: HTMLElement) => {
      await user.keyboard('{Shift>}');
      await user.click(element);
      await user.keyboard('{/Shift}');
    };
    // 1. Two main columns made uneven.
    await waitFor(() => expect(query(canvasElement, 'template-editor.guide.cols')).toHaveLength(4));
    const middle = center(guide(canvasElement, 'cols', 1)).clientX;
    await drag(guide(canvasElement, 'cols', 1), { clientX: middle - onScreen(canvasElement, NUDGE) });
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(NUDGED_COLS));
    // 2. One track selected is nothing to distribute; a second, with Shift held, is.
    await user.click(track('cols', 1));
    await waitFor(() => expect(pressed('cols')).toEqual([1]));
    await expect(await canvas.findByTestId('template-editor.distribute')).toBeDisabled();
    await shiftClick(track('cols', 2));
    await waitFor(() => expect(pressed('cols')).toEqual([1, 2]));
    await user.click(await canvas.findByTestId('template-editor.distribute'));
    await waitFor(() =>
      expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 46.5rem 46.5rem 47rem 10rem'),
    );
    // All three main columns the same size are even shares again.
    await shiftClick(track('cols', 3));
    await waitFor(() => expect(pressed('cols')).toEqual([1, 2, 3]));
    await user.click(await canvas.findByTestId('template-editor.distribute'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.cols')).toBe(EVEN_COLS));
    // 3. Rows too, and tracks that are not next to each other: the header and the footer share their heights.
    await user.click(track('rows', 0));
    await shiftClick(track('rows', 3));
    await waitFor(() => expect(pressed('rows')).toEqual([0, 3]));
    await expect(pressed('cols')).toEqual([]);
    await user.click(await canvas.findByTestId('template-editor.distribute'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('11.5rem 1fr 1fr 11.5rem'));
    // 4. Undo puts the rows back and leaves them selected; Shift-click takes a track out of the selection.
    await user.click(await canvas.findByTestId('template-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe(EVEN_ROWS));
    await expect(pressed('rows')).toEqual([0, 3]);
    await shiftClick(track('rows', 3));
    await waitFor(() => expect(pressed('rows')).toEqual([0]));
  },
};

export const DrawTest: Story = {
  args: Blank.args,
  play: async ({ canvasElement }) => {
    const page = () => query(canvasElement, 'template-editor.page')[0];
    const draw = (from: [number, number], to: [number, number]) =>
      drag(page(), trackCenter(canvasElement, ...to), trackCenter(canvasElement, ...from));
    // 1. No cells to start with.
    await waitFor(() => expect(query(canvasElement, 'template-editor.track.cols')).toHaveLength(5));
    await expect(cells(canvasElement)).toHaveLength(0);
    // 2. Dragging across tracks draws a cell over the rectangle of them, selected.
    await draw([1, 1], [2, 2]);
    await waitFor(() => expect(placements(canvasElement)).toEqual(['1 1 2 2']));
    await expect(cells(canvasElement)[0].getAttribute('aria-selected')).toBe('true');
    await expect(text(canvasElement, 'template-editor.story.grid')).toContain('<Cell colSpan="2" rowSpan="2">');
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
    const content = query(canvasElement, 'template-editor.content')[0];
    await expect(content.querySelector('[contenteditable="true"], textarea, input')).toBeNull();
  },
};

export const ArrangeTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const cell = (name: string) => cells(canvasElement).find((cell) => cell.textContent === name);
    const placement = (name: string) => cell(name)?.dataset.placement;
    const handle = (edge: string) =>
      query(canvasElement, 'template-editor.cell-handle').find((handle) => handle.dataset.edge === edge);
    const required = <T,>(value: T | undefined): T => {
      if (value === undefined) {
        throw new Error('Not found');
      }
      return value;
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    await expect(placement('Aside')).toBe('3 1 1 1');
    // 1. Dragging a cell moves it a whole track at a time, and selects it.
    await drag(required(cell('Aside')), trackCenter(canvasElement, 3, 2));
    await waitFor(() => expect(placement('Aside')).toBe('3 2 1 1'));
    await expect(cell('Aside')?.getAttribute('aria-selected')).toBe('true');
    // 2. Onto tracks another cell covers it does not go.
    await drag(required(cell('Aside')), trackCenter(canvasElement, 2, 2));
    await expect(placement('Aside')).toBe('3 2 1 1');
    // 3. The one selected cell has a handle on each edge and corner; an edge dragged takes the guide nearest.
    await waitFor(() => expect(query(canvasElement, 'template-editor.cell-handle')).toHaveLength(8));
    await drag(required(handle('0:-1')), { clientY: center(guide(canvasElement, 'rows', 0)).clientY + 6 });
    await waitFor(() => expect(placement('Aside')).toBe('3 1 1 2'));
    // 4. It stops at a cell in its way: the title covers the header row.
    await drag(required(handle('0:-1')), { clientY: center(guide(canvasElement, 'rows', 0)).clientY - 60 });
    await expect(placement('Aside')).toBe('3 1 1 2');
    // 5. A corner moves two edges: the body gives up its second column and its second row.
    await drag(required(cell('Body')), {});
    await waitFor(() => expect(cell('Body')?.getAttribute('aria-selected')).toBe('true'));
    await drag(required(handle('1:1')), {
      clientX: center(guide(canvasElement, 'cols', 1)).clientX + 4,
      clientY: center(guide(canvasElement, 'rows', 1)).clientY - 4,
    });
    await waitFor(() => expect(placement('Body')).toBe('1 1 1 1'));
    // 6. The arrow keys move the selected cell a track; Delete removes it.
    required(cell('Body')).focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(placement('Body')).toBe('2 1 1 1'));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(placement('Body')).toBe('2 2 1 1'));
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 7. Ctrl-Z in the page brings it back where it was.
    required(cell('Aside')).focus();
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(placement('Body')).toBe('2 2 1 1'));
  },
};

export const MainGridTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(4));
    // 1. Five columns: the main grid is even, the gutters keep their width, and the title and footer still span it.
    await userEvent.click(await canvas.findByTestId('template-editor.columns'));
    await userEvent.click(await body.findByTestId('template-editor.columns.5'));
    await waitFor(() =>
      expect(text(canvasElement, 'template-editor.story.cols')).toBe('10rem 1fr 1fr 1fr 1fr 1fr 10rem'),
    );
    await expect(placements(canvasElement)).toEqual(['1 0 5 1', '1 1 2 2', '3 1 1 1', '1 3 5 1']);
    // 2. One row: the body is one row high, and the footer follows the main grid up.
    await userEvent.click(await canvas.findByTestId('template-editor.rows'));
    await userEvent.click(await body.findByTestId('template-editor.rows.1'));
    await waitFor(() => expect(text(canvasElement, 'template-editor.story.rows')).toBe('15rem 1fr 8rem'));
    await expect(placements(canvasElement)).toEqual(['1 0 5 1', '1 1 2 1', '3 1 1 1', '1 2 5 1']);
    // 3. Two columns: the aside's column is gone, and the aside with it.
    await userEvent.click(await canvas.findByTestId('template-editor.columns'));
    await userEvent.click(await body.findByTestId('template-editor.columns.2'));
    await waitFor(() => expect(placements(canvasElement)).toEqual(['1 0 2 1', '1 1 2 1', '1 2 2 1']));
  },
};
