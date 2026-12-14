//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type Grid, type GridCell, formatGridTracks, gridToHtml } from '../../grid/index.ts';
import { GridEditor } from './index.ts';

type StoryProps = {
  /** The grid the story starts from. */
  grid: Grid;
  /** How far apart the lines are that a dragged guide is put on, in `rem`. */
  unit?: number;
  /** The parts of the editing the editor leaves out. */
  omit?: readonly GridEditor.Part[];
  /** When the rulers are shown. */
  rulers?: GridEditor.Rulers;
  /** Whether the story offers an edit made outside the editor, as one that arrives from a collaborator is. */
  outside?: boolean;
};

/** A grid of no stated size, which takes the space it is given, beside its tracks and its markup. */
const DefaultStory = ({ grid, unit, omit, outside }: StoryProps) => {
  const [value, setValue] = useState(grid);
  useLayoutEffect(() => setValue(grid), [grid]);
  const inner = value.cells.find((cell) => cell.grid)?.grid;

  return (
    <div className='grid grid-cols-[2fr_1fr] size-full'>
      <GridEditor.Root value={value} onChange={setValue} unit={unit} omit={omit}>
        <Panel.Root>
          <Panel.Header>
            <GridEditor.Toolbar />
          </Panel.Header>
          <Panel.Body>
            <GridEditor.Content />
          </Panel.Body>
        </Panel.Root>
      </GridEditor.Root>
      <dl className='overflow-auto p-4 font-mono text-xs'>
        {outside && (
          <button
            type='button'
            data-testid='grid-editor.story.outside'
            className='mb-2 underline'
            onClick={() => setValue((grid) => ({ ...grid, rows: [...grid.rows, { unit: 'fr', value: 1 }] }))}
          >
            Add a row from outside
          </button>
        )}
        <dt className='text-fg-subtle'>cols</dt>
        <dd data-testid='grid-editor.story.cols'>{formatGridTracks(value.cols)}</dd>
        <dt className='mt-2 text-fg-subtle'>rows</dt>
        <dd data-testid='grid-editor.story.rows'>{formatGridTracks(value.rows)}</dd>
        <dt className='mt-2 text-fg-subtle'>cols of the first grid in a cell</dt>
        <dd data-testid='grid-editor.story.inner'>{inner ? formatGridTracks(inner.cols) : 'none'}</dd>
        <dt className='mt-2 text-fg-subtle'>tailwind</dt>
        <dd>
          <pre data-testid='grid-editor.story.html' className='whitespace-pre-wrap'>
            {gridToHtml(value)}
          </pre>
        </dd>
      </dl>
    </div>
  );
};

/** What a fitted cell holds: text as long as its name, which a press selects through the editor's own selection. */
const FittedCell = ({ cell }: { cell: GridCell }) => {
  const { onSelect } = GridEditor.useGridEditor('FittedCell');
  return (
    <button
      type='button'
      data-testid='grid-editor.story.cell'
      className='px-2 py-1 text-start whitespace-nowrap'
      onClick={() => onSelect({ ...GridEditor.NO_SELECTION, cells: [cell.id] })}
    >
      {cell.name}
    </button>
  );
};

/** The cells a fitted grid has drawn, in order, so a test can tell which a change drew again. */
const drawn: string[] = [];

/** A grid the size of what its cells hold, with every part of the editing but selection left out. */
const FittedStory = ({ grid, omit, rulers }: StoryProps) => {
  const [value, setValue] = useState(grid);
  useLayoutEffect(() => setValue(grid), [grid]);
  const lengthen = useCallback<GridEditor.MenuExtension>(
    (menu) =>
      menu.action(
        'lengthen',
        {
          label: 'Lengthen the first cell',
          icon: 'ph--arrows-out-line-horizontal--regular',
          testId: 'grid-editor.story.lengthen',
        },
        () =>
          setValue((grid) => ({
            ...grid,
            cells: grid.cells.map((cell, index) => (index === 0 ? { ...cell, name: `${cell.name} and more` } : cell)),
          })),
      ),
    [],
  );
  const renderCell = useCallback<GridEditor.CellRenderer>((cell) => {
    drawn.push(cell.id);
    return <FittedCell cell={cell} />;
  }, []);

  return (
    <GridEditor.Root value={value} onChange={setValue} omit={omit} rulers={rulers} fitted>
      <Panel.Root>
        <Panel.Header>
          <GridEditor.Toolbar gridActions={lengthen} />
        </Panel.Header>
        <Panel.Body>
          <GridEditor.Content classNames='m-4' renderCell={renderCell} />
        </Panel.Body>
      </Panel.Root>
    </GridEditor.Root>
  );
};

const EVEN: Grid = {
  cols: [1, 2, 3].map(() => ({ unit: 'fr', value: 1 })),
  rows: [1, 2].map(() => ({ unit: 'fr', value: 1 })),
  cells: [],
};

/** A gutter each side of two even columns with a gap between them, as a page of two columns has. */
const GAPPED: Grid = {
  cols: [
    { unit: 'rem', value: 4, role: 'gutter' },
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 2, role: 'gutter' },
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 4, role: 'gutter' },
  ],
  rows: [{ unit: 'fr', value: 1 }],
  cells: [],
};

/** The same page with a cell in each of its two columns. */
const COLUMNS: Grid = {
  ...GAPPED,
  cells: [
    { id: 'left', col: 1, row: 0, colSpan: 1, rowSpan: 1 },
    { id: 'right', col: 3, row: 0, colSpan: 1, rowSpan: 1 },
  ],
};

/** A heading over three cells, the middle of which holds a grid of its own with two cells. */
const NESTED: Grid = {
  ...EVEN,
  cells: [
    { id: 'heading', col: 0, row: 0, colSpan: 3, rowSpan: 1 },
    { id: 'left', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
    {
      id: 'middle',
      col: 1,
      row: 1,
      colSpan: 1,
      rowSpan: 1,
      grid: {
        cols: [{ unit: 'fr', value: 1 }],
        rows: [
          { unit: 'fr', value: 1 },
          { unit: 'fr', value: 1 },
        ],
        cells: [
          { id: 'upper', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
          { id: 'lower', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
        ],
      },
    },
  ],
};

const ALL_PARTS: readonly GridEditor.Part[] = ['tracks', 'cells', 'nesting', 'alignment', 'history'];

/** Three columns of two rows, each as wide and as tall as what it holds. */
const FITTED: Grid = {
  cols: [1, 2, 3].map(() => ({ unit: 'auto', value: 1 })),
  rows: [1, 2].map(() => ({ unit: 'auto', value: 1 })),
  cells: ['Name', 'Quantity in stock', 'Note', 'Apple', '3', 'A note much longer than the others'].map(
    (name, index) => ({
      id: `cell-${index}`,
      name,
      col: index % 3,
      row: Math.floor(index / 3),
      colSpan: 1,
      rowSpan: 1,
    }),
  ),
};

const meta = {
  title: 'ui/react-ui-grid-layout/GridEditor',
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
 * A grid with no page: it takes the space the editor has, and one of its cells holds a grid of its own.
 *
 * Test:
 * 1. The grid fills the panel beside its rulers, whatever the panel's shape; resize the window and it follows.
 * 2. Drag a guide: only the column before it is given a new size, in whole rem. Near where it is half as many
 *    shares again as the next (`0.5fr`, `1fr`, `1.5fr`) the guide takes that line and the column is in `fr` again.
 * 3. Drag across empty tracks to draw a cell; drag a cell to move it; double-click it to name it.
 * 4. The cell "middle" shows the grid it holds. Double-click it: the editor shows that grid alone, and the line
 *    under it reads "Grid / middle". Guides, tracks and cells are now those of that grid.
 * 5. Press Escape (twice if something is selected), or "Edit the outer grid", to go back.
 * 6. Select a cell and press "Divide the cell with a grid" to give it one; "Remove the grid in the cell" takes it
 *    away with every cell in it.
 */
export const Default: Story = {
  args: { grid: NESTED },
};

/** Three even columns of two rows and no cells. */
export const Blank: Story = {
  args: { grid: EVEN },
};

/** The guide of a track in rem stops every two rem. */
export const CoarseUnit: Story = {
  args: { grid: GAPPED, unit: 2 },
};

/** The guide of a track in rem stops every half rem. */
export const FineUnit: Story = {
  args: { grid: GAPPED, unit: 0.5 },
};

/**
 * A grid at the size of what its cells hold, with nothing to edit but what a host adds.
 *
 * Test:
 * 1. Each column is as wide as its longest text, and the frames lie on the cells.
 * 2. There are no guides, no handles and no track sizes; the toolbar holds only the story's own action.
 * 3. Press a cell: its frame takes the selection. Press a ruler: the column or the row does.
 * 4. Press "Lengthen the first cell": the first column widens and every frame follows.
 */
export const Fitted: Story = {
  render: FittedStory,
  args: { grid: FITTED, omit: ALL_PARTS },
};

/**
 * A fitted grid whose rulers are shown only while it is in use.
 *
 * Test:
 * 1. At rest there is no ruler, and no space is kept for one: the grid starts where the content does.
 * 2. Move the pointer over a cell: the handle of its column and of its row appear, over what is around the grid.
 * 3. Press a handle, then move the pointer away: the handle stays while the track is selected.
 * 4. Press a cell and move the pointer off the grid: the handles go.
 * 5. Press Tab until the focus is in a cell: every handle appears, and Tab goes on to each; Enter selects its track.
 */
export const HoverRulers: Story = {
  render: FittedStory,
  args: { ...Fitted.args, rulers: 'hover' },
};

const query = (canvasElement: HTMLElement, testId: string) => [
  ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];

const text = (canvasElement: HTMLElement, testId: string) => query(canvasElement, testId)[0]?.textContent;

const cells = (canvasElement: HTMLElement) => query(canvasElement, 'grid-editor.cell');

const required = <T,>(value: T | undefined): T => {
  if (value === undefined) {
    throw new Error('Not found');
  }
  return value;
};

const guides = (canvasElement: HTMLElement) => query(canvasElement, 'grid-editor.guide.cols');

/**
 * The runner's own keyboard and pointer: whether a focus is shown as the keyboard's (`:focus-visible`) goes by what
 * the browser last took from the user, which an event made in the page is not.
 */
const realInput = async () => (await import('vitest/browser')).userEvent;

/** Drags the guide after column `index` by `distance` screen pixels, and gives the line it is then on, in rem. */
const dragGuide = async (canvasElement: HTMLElement, index: number, distance: number): Promise<number> => {
  await waitFor(() => expect(guides(canvasElement).length).toBeGreaterThan(index));
  const guide = guides(canvasElement)[index];
  const line = () => guides(canvasElement)[index]?.getAttribute('aria-valuenow');
  const before = line();
  const box = guide.getBoundingClientRect();
  const from = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const pointer = { pointerId: 1, button: 0 };
  await fireEvent.pointerDown(guide, { ...pointer, ...from });
  await fireEvent.pointerMove(guide, { ...pointer, ...from, clientX: from.clientX + distance });
  await fireEvent.pointerUp(guide, { ...pointer, ...from, clientX: from.clientX + distance });
  await waitFor(() => expect(line()).not.toBe(before));
  return Number(line());
};

export const FillTest: Story = {
  args: Blank.args,
  play: async ({ canvasElement }) => {
    // The grid has no shape of its own: it is as wide and as tall as the space beside the rulers.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.page')).toHaveLength(1));
    const content = query(canvasElement, 'grid-editor.content')[0];
    const spare = () => {
      const page = query(canvasElement, 'grid-editor.page')[0].getBoundingClientRect();
      const space = content.getBoundingClientRect();
      return Math.max((space.width - page.width) / 48, (space.height - page.height) / 72);
    };
    await waitFor(() => expect(spare()).toBeLessThan(1));
    // Near the line where the first column is one and a half times the next, the guide takes it: `1.5fr`.
    const [first] = query(canvasElement, 'grid-editor.track.cols');
    const width = first.getBoundingClientRect().width;
    await dragGuide(canvasElement, 0, (width * 2) / 7 + 3);
    await expect(text(canvasElement, 'grid-editor.story.cols')).toBe('1.5fr 1fr 1fr');
    // Anywhere else the column is a size: with no unit stated, a whole number of rem.
    await dragGuide(canvasElement, 0, width / 10);
    await expect(text(canvasElement, 'grid-editor.story.cols')).toMatch(/^\d+rem 1fr 1fr$/);
  },
};

export const CoarseUnitTest: Story = {
  args: CoarseUnit.args,
  play: async ({ canvasElement }) => {
    await expect((await dragGuide(canvasElement, 0, 45)) % 2).toBe(0);
    await expect(text(canvasElement, 'grid-editor.story.cols')).toMatch(/^\d+rem 1fr 2rem 1fr 4rem$/);
  },
};

export const FineUnitTest: Story = {
  args: FineUnit.args,
  play: async ({ canvasElement }) => {
    const line = await dragGuide(canvasElement, 0, 41);
    await expect((line * 2) % 1).toBe(0);
    await expect(text(canvasElement, 'grid-editor.story.cols')).toMatch(/^[\d.]+rem 1fr 2rem 1fr 4rem$/);
  },
};

export const NestTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const cell = (id: string) => cells(canvasElement).find((cell) => cell.dataset.cell === id);
    const depth = () => query(canvasElement, 'grid-editor.path')[0]?.dataset.depth;
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 1. A cell that holds a grid shows it, and a double click edits that grid in place of naming the cell.
    await expect(cell('middle')?.dataset.nested).toBe('true');
    await expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr');
    // The grid of the page itself is not named, and its edge is drawn where no ruler draws it.
    await expect(text(canvasElement, 'grid-editor.path')).toBe('');
    await expect(query(canvasElement, 'grid-editor.edge')).toHaveLength(1);
    await user.dblClick(required(cell('middle')));
    await waitFor(() => expect(depth()).toBe('1'));
    await expect(text(canvasElement, 'grid-editor.path')).toBe('Grid / middle');
    await waitFor(() => expect(cells(canvasElement).map((cell) => cell.dataset.cell)).toEqual(['upper', 'lower']));
    await expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(1);
    // 2. An edit acts on that grid and leaves the one around it alone.
    await user.click(await canvas.findByTestId('grid-editor.columns'));
    await user.click(await body.findByTestId('grid-editor.columns.2'));
    await waitFor(() => expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr 1fr'));
    await expect(text(canvasElement, 'grid-editor.story.cols')).toBe('1fr 1fr 1fr');
    // 3. A cell of the inner grid is given a grid in turn, two deep.
    await user.click(required(cell('upper')));
    await waitFor(() => expect(cell('upper')?.getAttribute('aria-selected')).toBe('true'));
    await user.click(await canvas.findByTestId('grid-editor.nest'));
    await waitFor(() => expect(depth()).toBe('2'));
    await expect(text(canvasElement, 'grid-editor.path')).toBe('Grid / middle / upper');
    // 4. Escape goes back a grid at a time.
    const content = query(canvasElement, 'grid-editor.content')[0];
    await fireEvent.keyDown(content, { key: 'Escape' });
    await waitFor(() => expect(depth()).toBe('1'));
    await fireEvent.keyDown(content, { key: 'Escape' });
    await fireEvent.keyDown(content, { key: 'Escape' });
    await waitFor(() => expect(depth()).toBe('0'));
    await expect(cells(canvasElement)).toHaveLength(3);
    // 5. The markup holds each grid in the cell that has it.
    await expect(text(canvasElement, 'grid-editor.story.html')).toContain('data-cell="lower"');
    // 6. Undo goes back through the grids the edits were made in.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr'));
  },
};

export const DragReplacedTest: Story = {
  args: { grid: GAPPED, outside: true },
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const cols = () => text(canvasElement, 'grid-editor.story.cols');
    const rows = () => text(canvasElement, 'grid-editor.story.rows');
    const line = () => guides(canvasElement)[1]?.getAttribute('aria-valuenow');
    await waitFor(() => expect(guides(canvasElement)).toHaveLength(4));
    const guide = guides(canvasElement)[1];
    const before = line();
    const box = guide.getBoundingClientRect();
    const from = { pointerId: 1, button: 0, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
    // 1. A drag shows where the guide would be and writes nothing.
    await fireEvent.pointerDown(guide, from);
    await fireEvent.pointerMove(guide, { ...from, clientX: from.clientX + 60 });
    await waitFor(() => expect(line()).not.toBe(before));
    await expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem');
    // 2. The grid is replaced from outside while the guide is held: the drag is dropped, and the guide is drawn on
    //    the line it has in the grid that arrived.
    await fireEvent.click(canvas.getByTestId('grid-editor.story.outside'));
    await waitFor(() => expect(rows()).toBe('1fr 1fr'));
    await waitFor(() => expect(line()).toBe(before));
    // 3. Moving on and letting go writes nothing over what arrived.
    await fireEvent.pointerMove(guide, { ...from, clientX: from.clientX + 90 });
    await fireEvent.pointerUp(guide, { ...from, clientX: from.clientX + 90 });
    await expect(line()).toBe(before);
    await expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem');
    await expect(rows()).toBe('1fr 1fr');
    await expect(canvas.getByTestId('grid-editor.undo')).toBeDisabled();
    // 4. A drag of the grid as it now is writes, and is one step to undo.
    await dragGuide(canvasElement, 1, 60);
    await expect(cols()).not.toBe('4rem 1fr 2rem 1fr 4rem');
    await expect(rows()).toBe('1fr 1fr');
    await user.click(canvas.getByTestId('grid-editor.undo'));
    await waitFor(() => expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem'));
    await expect(rows()).toBe('1fr 1fr');
    await expect(canvas.getByTestId('grid-editor.undo')).toBeDisabled();
  },
};

export const KeyboardSelectTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const keyboard = await realInput();
    const cell = (id: string) => required(cells(canvasElement).find((cell) => cell.dataset.cell === id));
    const selected = () =>
      cells(canvasElement)
        .filter((cell) => cell.getAttribute('aria-selected') === 'true')
        .map((cell) => cell.dataset.cell);
    const focused = () => canvasElement.ownerDocument.activeElement;
    const ringed = (id: string) => getComputedStyle(cell(id)).boxShadow !== 'none';
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 1. A press selects a cell; Tab then takes the focus to another, which shows it and is not selected.
    await user.click(cell('middle'));
    await waitFor(() => expect(selected()).toEqual(['middle']));
    await expect(ringed('left')).toBe(false);
    await keyboard.keyboard('{Shift>}{Tab}{/Shift}');
    await waitFor(() => expect(focused()).toBe(cell('left')));
    await expect(selected()).toEqual(['middle']);
    await expect(ringed('left')).toBe(true);
    // 2. The keys that edit a cell are for the cell with the focus: they leave the one selected elsewhere alone.
    await keyboard.keyboard('{ArrowRight}');
    await keyboard.keyboard('{Delete}');
    await expect(cells(canvasElement)).toHaveLength(3);
    await expect(cell('middle').dataset.placement).toBe('1 1 1 1');
    // 3. Space selects the cell with the focus, which still shows the focus.
    await keyboard.keyboard(' ');
    await waitFor(() => expect(selected()).toEqual(['left']));
    await expect(ringed('left')).toBe(true);
    // 4. The arrow keys move the selected cell the focus is on, and no other.
    await keyboard.keyboard('{Tab}');
    await waitFor(() => expect(focused()).toBe(cell('middle')));
    await keyboard.keyboard('{ArrowRight}');
    await expect(cell('middle').dataset.placement).toBe('1 1 1 1');
    await keyboard.keyboard(' ');
    await waitFor(() => expect(selected()).toEqual(['middle']));
    await keyboard.keyboard('{ArrowRight}');
    await waitFor(() => expect(cell('middle').dataset.placement).toBe('2 1 1 1'));
    await expect(cell('left').dataset.placement).toBe('0 1 1 1');
    // 5. Delete removes it.
    await keyboard.keyboard('{Delete}');
    await waitFor(() => expect(cells(canvasElement).map((cell) => cell.dataset.cell)).toEqual(['heading', 'left']));
  },
};

/**
 * Two columns with a gap between them.
 *
 * Test:
 * 1. Double-click the size of the second column on the ruler, type `2fr` and press Enter: it is twice the fourth.
 * 2. Double-click the gap, type `4` and press Enter: the gap is 4rem, and the columns keep their ratio.
 * 3. Type a size that is no size (`wide`): Enter leaves it open, and Escape puts it away with nothing changed.
 * 4. Drag the right edge of the second column: it alone is given a new size, in whole rem; the gap moves along and
 *    keeps its size, and the fourth column gives way. Near where the column is `0.5fr`, `1fr`, `1.5fr`, `2fr` and
 *    so on the edge takes that line, and the column is in `fr` again.
 * 7. Tab to that edge and press the arrow keys: a rem a press, ten with Shift.
 * 5. Drag the right edge of the gap: the gap is given a new size in rem, and the columns keep their ratio.
 * 6. Drag the right edge of the fourth column: nothing after it can give way, so the gutter after it changes.
 */
export const Gapped: Story = {
  args: { grid: GAPPED },
};

export const CountTest: Story = {
  args: { grid: COLUMNS },
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const cols = () => text(canvasElement, 'grid-editor.story.cols');
    const placed = () => cells(canvasElement).map((cell) => `${cell.dataset.cell}: ${cell.dataset.placement}`);
    const choose = async (count: number) => {
      await user.click(await canvas.findByTestId('grid-editor.columns'));
      await user.click(await body.findByTestId(`grid-editor.columns.${count}`));
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    // 1. The page has two columns either side of a gap, so two is no change: nothing is written.
    await choose(2);
    await expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem');
    await expect(placed()).toEqual(['left: 1 0 1 1', 'right: 3 0 1 1']);
    await expect(canvas.getByTestId('grid-editor.undo')).toBeDisabled();
    // 2. A third column comes after the second, behind a gap like theirs; both cells stay where they were.
    await choose(3);
    await waitFor(() => expect(cols()).toBe('4rem 1fr 2rem 1fr 2rem 1fr 4rem'));
    await expect(placed()).toEqual(['left: 1 0 1 1', 'right: 3 0 1 1']);
    // 3. Taken away again it goes with its gap, and both cells are still there.
    await choose(2);
    await waitFor(() => expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem'));
    await expect(placed()).toEqual(['left: 1 0 1 1', 'right: 3 0 1 1']);
  },
};

/**
 * A right-click on a ruler opens the menu of its track, in place of the app's own.
 *
 * Test:
 * 1. Right-click the first column's size on the ruler: the menu offers to insert a column either side, to move it
 *    left (disabled, it is the first) or right, and to remove it. No Home, Back or Forward.
 * 2. Insert a column right: the cells after it move along, and the new column is selected.
 * 3. Right-click the column of the cell "right" and move it left: the cell goes with it.
 * 4. Right-click the inserted column and remove it; undo puts it back.
 * 5. Focus a row's size and press Shift+F10: the row's menu opens, with nothing to move to and the only row not to
 *    be removed. Escape closes it and the focus is on the row again.
 */
export const HeaderMenu: Story = {
  args: { grid: COLUMNS },
};

export const HeaderMenuTest: Story = {
  args: HeaderMenu.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const track = (axis: 'cols' | 'rows', index: number) =>
      required(query(canvasElement, `grid-editor.track.${axis}`)[index]);
    const cols = () => text(canvasElement, 'grid-editor.story.cols');
    const placed = () => cells(canvasElement).map((cell) => `${cell.dataset.cell}: ${cell.dataset.placement}`);
    const item = (kind: string) => body.findByTestId(`grid-editor.track.${kind}`);
    const disabled = async (kind: string) => (await item(kind)).hasAttribute('data-disabled');
    const closed = () => waitFor(() => expect(body.queryByTestId('grid-editor.track.remove')).toBeNull());
    /** Right-clicks a track, and gives whether the click was kept from every other menu. */
    const openMenu = async (axis: 'cols' | 'rows', index: number) => {
      const kept = !fireEvent.contextMenu(track(axis, index));
      await item('remove');
      return kept;
    };
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
    await expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem');

    // 1. The menu of the first column, and none of the app's.
    await expect(await openMenu('cols', 0)).toBe(true);
    for (const name of ['Home', 'Back', 'Forward']) {
      await expect(body.queryByRole('menuitem', { name })).toBeNull();
    }
    for (const name of ['Insert column left', 'Insert column right', 'Move column left', 'Move column right']) {
      await expect(body.getByRole('menuitem', { name })).toBeInTheDocument();
    }
    await expect(body.getByRole('menuitem', { name: 'Remove column' })).toBeInTheDocument();
    await expect(await disabled('move-before')).toBe(true);
    await expect(await disabled('move-after')).toBe(false);
    await expect(await disabled('remove')).toBe(false);
    await expect(track('cols', 0).getAttribute('aria-pressed')).toBe('true');

    // 2. Insert a column after it: the cells after it move along, and the new column is selected.
    await user.click(await item('insert-after'));
    await closed();
    await waitFor(() => expect(cols()).toBe('4rem 1fr 1fr 2rem 1fr 4rem'));
    await expect(placed()).toEqual(['left: 2 0 1 1', 'right: 4 0 1 1']);
    await waitFor(() => expect(track('cols', 1).getAttribute('aria-pressed')).toBe('true'));

    // 3. Move the column of "right" before the gap: the cell goes with it.
    await openMenu('cols', 4);
    await user.click(await item('move-before'));
    await closed();
    await waitFor(() => expect(cols()).toBe('4rem 1fr 1fr 1fr 2rem 4rem'));
    await expect(placed()).toEqual(['left: 2 0 1 1', 'right: 3 0 1 1']);

    // 4. Remove the inserted column; undo puts it back, as for any other edit.
    await openMenu('cols', 1);
    await user.click(await item('remove'));
    await closed();
    await waitFor(() => expect(cols()).toBe('4rem 1fr 1fr 2rem 4rem'));
    await expect(placed()).toEqual(['left: 1 0 1 1', 'right: 2 0 1 1']);
    await user.click(canvas.getByTestId('grid-editor.undo'));
    await waitFor(() => expect(cols()).toBe('4rem 1fr 1fr 1fr 2rem 4rem'));

    // 5. Shift+F10 opens the menu of the row with the focus; Escape gives the focus back to the row.
    track('rows', 0).focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    await expect(await body.findByRole('menuitem', { name: 'Insert row above' })).toBeInTheDocument();
    await expect(await disabled('move-before')).toBe(true);
    await expect(await disabled('move-after')).toBe(true);
    await expect(await disabled('remove')).toBe(true);
    await user.keyboard('{Escape}');
    await closed();
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toBe(track('rows', 0)));
  },
};

export const TrackSizeTest: Story = {
  args: Gapped.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const track = (index: number) => required(query(canvasElement, 'grid-editor.track.cols')[index]);
    const cols = () => text(canvasElement, 'grid-editor.story.cols');
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(5));
    // 1. A size typed for one of two columns a gap divides is their ratio, which no guide can be dragged to.
    await user.dblClick(track(1));
    const size = await canvas.findByTestId('grid-editor.track-size');
    await expect(size).toHaveValue('1fr');
    await expect(track(1).getAttribute('aria-pressed')).toBe('true');
    await user.keyboard('2fr{Enter}');
    await waitFor(() => expect(cols()).toBe('4rem 2fr 2rem 1fr 4rem'));
    await expect(canvas.queryByTestId('grid-editor.track-size')).toBeNull();
    // The keyboard is the track's again, and Enter opens the size it now has.
    await expect(canvasElement.ownerDocument.activeElement).toBe(track(1));
    await user.keyboard('{Enter}');
    await expect(await canvas.findByTestId('grid-editor.track-size')).toHaveValue('2fr');
    // 2. Escape leaves the size as it was, whatever was typed.
    await user.keyboard('5fr{Escape}');
    await waitFor(() => expect(canvas.queryByTestId('grid-editor.track-size')).toBeNull());
    await expect(cols()).toBe('4rem 2fr 2rem 1fr 4rem');
    // 3. A number alone is in the unit the track has; the shares give way and keep their ratio.
    await user.dblClick(track(2));
    await user.keyboard('4{Enter}');
    await waitFor(() => expect(cols()).toBe('4rem 2fr 4rem 1fr 4rem'));
    // 4. What is no size is not entered: the input stays, marked, until a size is typed.
    await user.dblClick(track(3));
    await user.keyboard('wide{Enter}');
    await expect(await canvas.findByTestId('grid-editor.track-size')).toHaveAttribute('aria-invalid', 'true');
    await expect(cols()).toBe('4rem 2fr 4rem 1fr 4rem');
    await user.clear(await canvas.findByTestId('grid-editor.track-size'));
    await user.keyboard('20rem{Enter}');
    await waitFor(() => expect(cols()).toBe('4rem 2fr 4rem 20rem 4rem'));
    // 5. With no share left to take the rest the size typed is still had: the next column becomes the share.
    await user.dblClick(track(1));
    await user.keyboard('30rem{Enter}');
    await waitFor(() => expect(cols()).toBe('4rem 30rem 4rem 1fr 4rem'));
    // 6. Each size entered is one step to undo.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(cols()).toBe('4rem 2fr 4rem 20rem 4rem'));
  },
};

export const GuideTest: Story = {
  args: Gapped.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const track = (index: number) => required(query(canvasElement, 'grid-editor.track.cols')[index]);
    const cols = () => text(canvasElement, 'grid-editor.story.cols') ?? '';
    const sizes = () => cols().split(' ');
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(5));
    const width = (index: number) => track(index).getBoundingClientRect().width;
    const shared = width(1) + width(3);
    // 1. Near the line where a column is twice the next its right edge takes it: the column is `2fr`, a share
    //    still, and every other track is as it was written.
    await dragGuide(canvasElement, 1, shared / 6 + 3);
    await expect(cols()).toBe('4rem 2fr 2rem 1fr 4rem');
    // 2. Anywhere else the column is a size, a whole number of rem, and the other column takes what is left.
    await dragGuide(canvasElement, 1, -shared / 30);
    await expect(cols()).toMatch(/^4rem \d+rem 2rem 1fr 4rem$/);
    // 3. Dragged back near where the two columns are even, it is a share again.
    await dragGuide(canvasElement, 1, (width(1) + width(3)) / 2 - width(1) + 3);
    await expect(cols()).toBe('4rem 1fr 2rem 1fr 4rem');
    // 4. The right edge of the gap sizes the gap, in whole rem; the columns keep the ratio they had.
    await dragGuide(canvasElement, 2, 37);
    await expect(cols()).toMatch(/^4rem 1fr \d+rem 1fr 4rem$/);
    await expect(Number.parseFloat(sizes()[2])).toBeGreaterThan(2);
    // 5. With no share after the last column the gutter after it is the one that changes.
    const gap = sizes()[2];
    await dragGuide(canvasElement, 3, 37);
    await expect(cols()).toBe(`4rem 1fr ${gap} 1fr 2rem`);
    // 6. Each drag is one step to undo.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(cols()).toBe(`4rem 1fr ${gap} 1fr 4rem`));
    // 7. An arrow key moves the column's edge a rem, and the column is a size.
    guides(canvasElement)[1].focus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(cols()).toMatch(new RegExp(`^4rem \\d+rem ${gap} 1fr 4rem$`)));
  },
};

export const OmitTest: Story = {
  args: { grid: NESTED, omit: ['tracks', 'nesting'] },
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 1. The parts left out take their guides and their actions with them, and the others stay.
    await expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(0);
    await expect(query(canvasElement, 'grid-editor.path')).toHaveLength(0);
    for (const action of ['columns', 'rows', 'distribute', 'nest', 'unnest', 'enter', 'leave']) {
      await expect(canvas.queryByTestId(`grid-editor.${action}`)).toBeNull();
    }
    for (const action of ['undo', 'redo', 'align', 'justify', 'remove-cell']) {
      await expect(canvas.queryByTestId(`grid-editor.${action}`)).not.toBeNull();
    }
    // A ruler that states no size takes none.
    await user.dblClick(required(query(canvasElement, 'grid-editor.track.cols')[0]));
    await expect(canvas.queryByTestId('grid-editor.track-size')).toBeNull();
    // 2. A cell that holds a grid is not opened, and what is offered still edits.
    const middle = required(cells(canvasElement).find((cell) => cell.dataset.cell === 'middle'));
    await user.dblClick(middle);
    await expect(cells(canvasElement).map((cell) => cell.dataset.cell)).toContain('middle');
    await user.click(await canvas.findByTestId('grid-editor.remove-cell'));
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(2));
  },
};

export const FittedTest: Story = {
  render: FittedStory,
  args: Fitted.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const live = (id: string | undefined) =>
      required(
        canvasElement.querySelector<HTMLElement>(`[data-testid="grid-editor.fitted"] [data-cell="${id}"]`) ?? undefined,
      );
    const frame = (id: string) => required(cells(canvasElement).find((cell) => cell.dataset.cell === id));
    /** Every frame lies on the cell it frames, give or take the line it shares with the frame beside it. */
    const coincide = () =>
      waitFor(async () => {
        await expect(cells(canvasElement)).toHaveLength(6);
        for (const frame of cells(canvasElement)) {
          const [drawn, held] = [frame.getBoundingClientRect(), live(frame.dataset.cell).getBoundingClientRect()];
          for (const side of ['left', 'top', 'right', 'bottom'] as const) {
            await expect(Math.abs(drawn[side] - held[side])).toBeLessThan(1.5);
          }
        }
      });
    // 1. The tracks are as wide as what they hold, and the frames are where the browser put the cells.
    await coincide();
    const width = (id: string) => live(id).getBoundingClientRect().width;
    await expect(width('cell-2')).toBeGreaterThan(width('cell-0') + 20);
    // 2. Nothing is offered but what the host adds.
    await expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(0);
    await expect(query(canvasElement, 'grid-editor.path')).toHaveLength(0);
    for (const action of ['undo', 'columns', 'align', 'remove-cell', 'nest']) {
      await expect(canvas.queryByTestId(`grid-editor.${action}`)).toBeNull();
    }
    await expect(query(canvasElement, 'grid-editor.track.cols').map((track) => track.textContent)).toEqual([
      '',
      '',
      '',
    ]);
    // 3. A press reaches what the cell holds, which selects it; the keys that edit cells do nothing.
    await user.click(within(live('cell-4')).getByTestId('grid-editor.story.cell'));
    await waitFor(() => expect(frame('cell-4').getAttribute('aria-selected')).toBe('true'));
    await fireEvent.keyDown(query(canvasElement, 'grid-editor.content')[0], { key: 'Delete' });
    await expect(cells(canvasElement)).toHaveLength(6);
    // 4. A ruler selects its track.
    await user.click(query(canvasElement, 'grid-editor.track.cols')[1]);
    await waitFor(() =>
      expect(query(canvasElement, 'grid-editor.track.cols')[1].getAttribute('aria-pressed')).toBe('true'),
    );
    await expect(frame('cell-4').getAttribute('aria-selected')).toBe('false');
    // 5. What a cell holds grows, and the lines are read again.
    const before = width('cell-0');
    await user.click(await canvas.findByTestId('grid-editor.story.lengthen'));
    await waitFor(() => expect(width('cell-0')).toBeGreaterThan(before + 20));
    await coincide();
  },
};

/** A press draws again only the cells it selects and those it no longer does, however many the grid holds. */
export const FittedRedrawTest: Story = {
  render: FittedStory,
  args: Fitted.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const press = async (id: string) => {
      const live = required(
        canvasElement.querySelector<HTMLElement>(`[data-testid="grid-editor.fitted"] [data-cell="${id}"]`) ?? undefined,
      );
      await user.click(within(live).getByTestId('grid-editor.story.cell'));
      await waitFor(() =>
        expect(
          cells(canvasElement)
            .find((cell) => cell.dataset.cell === id)
            ?.getAttribute('aria-selected'),
        ).toBe('true'),
      );
    };
    await press('cell-4');
    drawn.length = 0;
    await press('cell-1');
    await expect([...new Set(drawn)].toSorted()).toEqual(['cell-1', 'cell-4']);
  },
};

export const HoverRulersTest: Story = {
  render: FittedStory,
  args: HoverRulers.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const real = await realInput();
    /** The tracks of an axis whose handle is drawn. */
    const drawn = (axis: 'cols' | 'rows') =>
      query(canvasElement, `grid-editor.track.${axis}`).flatMap((track, index) =>
        getComputedStyle(track).visibility === 'visible' ? [index] : [],
      );
    const handles = (cols: number[], rows: number[]) =>
      waitFor(async () => {
        await expect(drawn('cols')).toEqual(cols);
        await expect(drawn('rows')).toEqual(rows);
      });
    /** Moves the pointer to the middle of an element, as a hand does: the handles go by where the pointer is. */
    const point = (target: HTMLElement) => {
      const { left, top, width, height } = target.getBoundingClientRect();
      return user.pointer({ target, coords: { clientX: left + width / 2, clientY: top + height / 2 } });
    };
    const button = (id: string) =>
      within(
        required(
          canvasElement.querySelector<HTMLElement>(`[data-testid="grid-editor.fitted"] [data-cell="${id}"]`) ??
            undefined,
        ),
      ).getByTestId('grid-editor.story.cell');
    // 1. At rest no handle is drawn, and no space is kept for one beyond the pixel the grid's outer line is drawn
    //    in: the grid starts where the content does. The rows' handles are after the grid, the columns' over it.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(3));
    await handles([], []);
    const [page] = query(canvasElement, 'grid-editor.fitted');
    const [content] = query(canvasElement, 'grid-editor.content');
    const [cols] = query(canvasElement, 'grid-editor.ruler.cols');
    const [rows] = query(canvasElement, 'grid-editor.ruler.rows');
    await expect(cols.getBoundingClientRect().bottom).toBeCloseTo(page.getBoundingClientRect().top, 0);
    await expect(rows.getBoundingClientRect().left).toBeCloseTo(page.getBoundingClientRect().right, 0);
    await expect(page.getBoundingClientRect().left - content.getBoundingClientRect().left).toBeCloseTo(1, 0);
    await expect(page.getBoundingClientRect().top - content.getBoundingClientRect().top).toBeCloseTo(1, 0);
    // 2. The pointer over a cell draws the handle of its column and of its row and no other, and they follow it.
    await point(button('cell-0'));
    await handles([0], [0]);
    await point(button('cell-4'));
    await handles([1], [1]);
    // 3. On a handle the pointer is over one track only, and the handle of the other axis goes.
    await point(query(canvasElement, 'grid-editor.track.cols')[1]);
    await handles([1], []);
    // 4. A selected track keeps its handle wherever the pointer is. The press is the runner's own, so the focus it
    //    leaves on the handle is a pointer's, which draws no other handle.
    await real.click(query(canvasElement, 'grid-editor.track.cols')[1]);
    await waitFor(() =>
      expect(query(canvasElement, 'grid-editor.track.cols')[1].getAttribute('aria-pressed')).toBe('true'),
    );
    await point(button('cell-0'));
    await handles([0, 1], [0]);
    await point(required(canvasElement.ownerDocument.body));
    await handles([1], []);
    // 5. A cell takes the selection from the track, and no handle is left once the pointer is off the grid.
    await user.click(button('cell-4'));
    await point(required(canvasElement.ownerDocument.body));
    await handles([], []);
    // 6. Tab takes the focus to the next cell, and with the keyboard's focus in the grid every handle is drawn.
    const focused = () => canvasElement.ownerDocument.activeElement;
    await real.keyboard('{Tab}');
    await waitFor(() => expect(focused()).toBe(button('cell-5')));
    await handles([0, 1, 2], [0, 1]);
    //    A press on the cell that has the focus moves no focus, and ends the keyboard's turn all the same.
    await real.click(button('cell-5'));
    await handles([2], [1]);
    //    The keys take their turn back: a handle that is not drawn is not in the order Tab goes by.
    await real.keyboard('{Shift>}{Tab}{/Shift}');
    await waitFor(() => expect(focused()).toBe(button('cell-4')));
    await real.keyboard('{Tab}');
    await waitFor(() => expect(focused()).toBe(button('cell-5')));
    await handles([0, 1, 2], [0, 1]);
    // 7. Tab goes on to each handle, the columns' and then the rows', and they stay drawn while it is on one.
    await real.keyboard('{Tab}');
    await waitFor(() => expect(focused()).toBe(query(canvasElement, 'grid-editor.track.cols')[0]));
    await real.keyboard('{Tab}{Tab}{Tab}');
    await waitFor(() => expect(focused()).toBe(query(canvasElement, 'grid-editor.track.rows')[0]));
    await handles([0, 1, 2], [0, 1]);
    // 8. Enter on a handle selects its track.
    await real.keyboard('{Enter}');
    await waitFor(() =>
      expect(query(canvasElement, 'grid-editor.track.rows')[0].getAttribute('aria-pressed')).toBe('true'),
    );
    // 9. A press with the pointer takes the focus back, and only the selected track and the tracks under the
    //    pointer keep their handles.
    await real.click(button('cell-4'));
    await handles([1], [1]);
    await point(button('cell-4'));
    await point(required(canvasElement.ownerDocument.body));
    await handles([], []);
  },
};
