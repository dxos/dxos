//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useRef, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { Dnd } from '@dxos/react-ui-dnd';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as UiLayout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { cardDefaultInlineSize } from '@dxos/ui-theme';

import { translations } from '#translations';

import { Board, type BoardController, type BoardRootProps } from './Board.tsx';
import { type GridMode, type GridPosition, type Layout, rejectIfNoFit, resizeToFit } from './engine.ts';
import { type Tracks as TrackSizes } from './tracks.ts';

type TestItem = {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  image?: string;
};

const NAMES = [
  'Alice Ashe',
  'Bartholomew Okonkwo-Lindqvist',
  'Chen Wei',
  'Dolores Haze',
  'Emeka Nwosu',
  'Fatima al-Zahra',
  'Giovanni Rossi',
  'Hana Kobayashi',
];

const ROLES = [
  'Engineering Manager, Platform Infrastructure and Developer Experience',
  'Designer',
  'Product Lead',
  'Account Executive',
  'Research Scientist',
];

const NOTES = [
  'Owns the sync roadmap.',
  'Met at the Lisbon offsite; follow up about the pilot, the pricing questions and the data-residency requirements their legal team raised.',
  'Prefers async updates.',
  'Introduced us to the hardware partner and has been the main point of contact since the first workshop in March.',
  undefined,
];

// 12x12 board with a tile in each corner, one in the centre, and the rest spread between them with a
// free gutter — exercises the edges (auto-scroll, overscroll, centering a far cell) and leaves room to drop.
const TILE_COLUMNS = [0, 3, 7, 10];

const tilePositions: GridPosition[] = [
  ...TILE_COLUMNS.flatMap((y) => TILE_COLUMNS.map((x) => ({ x, y, w: 2, h: 2 }))),
  { x: 5, y: 5, w: 2, h: 2 },
];

/** Deterministic people-like tiles (no randomness, so stories are stable) with varied text lengths. */
const testItems: TestItem[] = tilePositions.map((_, index) => ({
  id: String(index),
  title: NAMES[index % NAMES.length],
  subtitle: ROLES[index % ROLES.length],
  description: NOTES[(index * 3) % NOTES.length],
}));

// Same items with a poster image per tile (seeded for stable stories).
const posterItems: TestItem[] = ((seed = 42) =>
  testItems.map((item, index) => {
    // Deterministic pseudo-random id for picsum so stories are stable without Math.random.
    const pic = (seed * (index + 7)) % 1000;
    return { ...item, image: `https://picsum.photos/seed/${pic}/600/400` };
  }))();

const defaultLayout: Layout = {
  items: Object.fromEntries(tilePositions.map((position, index) => [String(index), position])),
};

// A 12x12 initial board.
const defaultBounds = { columns: 12, rows: 12 };

/** Card content for a tile's body; the cell itself supplies the `Card.Root` and header. */
const TileContent = ({ item }: { item: TestItem }) => (
  <UiLayout.Flex column gap='xs' classNames='px-2 pb-2 min-w-0'>
    {item.subtitle && <Card.Text truncate>{item.subtitle}</Card.Text>}
    {item.description && (
      <Card.Text variant='muted' lines={3}>
        {item.description}
      </Card.Text>
    )}
  </UiLayout.Flex>
);

type StoryArgs = BoardRootProps & {
  items: TestItem[];
  /** Hold the track sizes in story state and let the guides change them. */
  guides?: boolean;
  /** Outline the grid's cells. */
  borders?: boolean;
};

const DefaultStory = ({
  layout: layoutProp,
  items: itemsProp,
  mode,
  zoom: zoomProp,
  tracks: tracksProp,
  bounds = defaultBounds,
  guides,
  borders,
  ...props
}: StoryArgs) => {
  const [items, setItems] = useState(itemsProp ?? testItems);
  const [layout, setLayout] = useState<Layout>(layoutProp ?? defaultLayout);
  const [tracks, setTracks] = useState<TrackSizes | undefined>(tracksProp);
  const [zoom, setZoom] = useState(zoomProp ?? 1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const controller = useRef<BoardController>(null);

  // Center the newly-selected cell (a story-level choice — the component itself doesn't move on select).
  const handleSelectedChange = useCallback<NonNullable<BoardRootProps['onSelectedChange']>>((next) => {
    setSelected(next);
    const id = next.values().next().value;
    if (id) {
      controller.current?.center(id);
    }
  }, []);

  const handleAdd = useCallback<NonNullable<BoardRootProps['onAdd']>>(
    (position) => {
      // Derive the id from the max numeric id + 1 so ids stay unique after deletions (not items.length).
      const next = items.reduce((max, item) => Math.max(max, Number.parseInt(item.id) || 0), 0) + 1;
      const id = next.toString();
      // In media mode (existing tiles carry images) give new tiles a poster too; seed it from the id
      // so it's stable per add (matching the seeded posterItems, no Math.random).
      const media = items.some((item) => item.image);
      const image = media ? `https://picsum.photos/seed/${(next * 137 + 7) % 1000}/600/400` : undefined;
      setItems([...items, { id, title: `Widget ${id}`, image }]);
      setLayout((layout) => ({ ...layout, items: { ...layout.items, [id]: position } }));
    },
    [items],
  );

  const handleDelete = useCallback<NonNullable<BoardRootProps['onDelete']>>((id: string) => {
    setItems((items) => items.filter((item) => item.id !== id));
    setLayout((layout) => {
      const { [id]: _removed, ...rest } = layout.items;
      return { ...layout, items: rest };
    });
  }, []);

  return (
    <Dnd.Root>
      <Board.Root
        {...props}
        ref={controller}
        layout={layout}
        mode={mode}
        tracks={tracks}
        onTracksChange={guides ? setTracks : undefined}
        bounds={bounds}
        zoom={zoom}
        onZoomChange={setZoom}
        selected={selected}
        onSelectedChange={handleSelectedChange}
        onChange={setLayout}
        onAdd={handleAdd}
        onDelete={handleDelete}
      >
        {/* Scroll viewport: sized to the full grid bounds; auto-scrolls when dragging/resizing near an edge. */}
        <Panel.Root>
          <Panel.Header>
            <Toolbar.Root>
              <Button.Root
                icon='ph--crosshair--regular'
                iconOnly
                label='Center board'
                onClick={() => controller.current?.center()}
              />
              <Button.Root onClick={() => setZoom(1)} disabled={zoom === 1}>
                {Math.round(zoom * 100)}%
              </Button.Root>
            </Toolbar.Root>
          </Panel.Header>
          <Panel.Body asChild>
            <Board.Container>
              <Board.Viewport>
                <Board.Backdrop borders={borders} />
                <Board.Guides />
                <Board.Content>
                  {items.map((item) => {
                    const itemLayout = layout.items[item.id];
                    return itemLayout ? (
                      <Board.Cell
                        item={item}
                        layout={itemLayout}
                        key={item.id}
                        title={<Card.Title truncate>{item.title}</Card.Title>}
                      >
                        {item.image ? (
                          <img src={item.image} alt='' className='size-full object-cover' />
                        ) : (
                          <TileContent item={item} />
                        )}
                      </Board.Cell>
                    ) : null;
                  })}
                </Board.Content>
              </Board.Viewport>
              <div className='absolute bottom-4 left-4 z-10 flex flex-col items-end gap-2'>
                <Board.Zoom />
              </div>
              <div className='absolute bottom-4 right-4 z-10 flex flex-col items-end gap-2'>
                <Board.Map classNames='w-40' />
              </div>
            </Board.Container>
          </Panel.Body>
        </Panel.Root>
      </Board.Root>
    </Dnd.Root>
  );
};

const meta = {
  title: 'ui/react-ui-board/Board',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  args: {
    readonly: false,
    borders: true,
  },
  argTypes: {
    readonly: { control: 'boolean', description: 'Hides the guides and the tile handles.' },
    borders: { control: 'boolean', description: 'Outlines the grid cells.' },
  },
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Default resolver (`pushToFit`): dropping/resizing pushes occupants out of the way. */
export const Default: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    debug: true,
  },
};

/** `pack` mode: after a move/resize the layout compacts upward. */
export const Pack: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'pack' satisfies GridMode,
  },
};

/** Card-sized cells (the default is compact/half-size). */
export const Large: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    cellSize: {
      width: cardDefaultInlineSize,
      height: cardDefaultInlineSize,
    },
  },
};

/** Tiles with a poster image filling the body (title still in the header). */
export const Media: Story = {
  args: {
    items: posterItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
  },
};

/**
 * `resizeToFit` resolver: a tile dropped/resized onto a neighbour shrinks to the free space rather
 * than pushing others (rejects if not even 1×1 fits).
 */
export const ResizeToFit: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    resolver: resizeToFit,
  },
};

/**
 * `rejectIfNoFit` resolver: a drop is only accepted where the tile fits in free space; otherwise the
 * tile springs back and nothing else moves.
 */
export const RejectIfNoFit: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    resolver: rejectIfNoFit,
  },
};

/**
 * Overscroll: the board is padded by half the viewport, so any cell — including the corners — can be
 * scrolled to the centre (select a card and it centres; drag to an edge and keep going).
 */
export const Overscroll: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    selectionMode: 'single',
    overscroll: true,
  },
};

/** `margin: 1` — one cell of perimeter breathing room around the grid so tiles aren't flush to the
 * board edges (the margin scales with the board when zooming). */
export const Margin: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    margin: 1,
    debug: true,
  },
};

/** Single-select: clicking a card selects it (clicking it again clears); at most one is selected. */
export const SingleSelect: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    selectionMode: 'single',
    debug: true,
  },
};

/** Multi-select: click selects only that card; shift-click adds/removes cards from the selection. */
export const MultiSelect: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    selectionMode: 'multi',
  },
};

/** Tracks of different sizes: a wide second column, a narrow fourth, and a tall second row. */
export const Tracks: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    tracks: {
      cols: {
        size: cardDefaultInlineSize,
        overrides: { '1': cardDefaultInlineSize * 2, '3': cardDefaultInlineSize / 2 },
      },
      rows: { size: cardDefaultInlineSize, overrides: { '1': cardDefaultInlineSize * 1.5 } },
    },
    debug: true,
  },
};

/** Draggable guides: drag a gutter line (or focus it and use the arrow keys) to resize the track before it. */
export const Guides: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    guides: true,
  },
};

/** The working canvas: no bounds, so it grows in all four directions as tiles are dropped near an edge. */
export const Infinite: Story = {
  args: {
    items: testItems.slice(0, 4),
    layout: {
      items: {
        '0': { x: 0, y: 0, w: 2, h: 2 },
        '1': { x: 2, y: 0 },
        '2': { x: 3, y: 1, w: 1, h: 2 },
        '3': { x: 0, y: 2 },
      },
    },
    mode: 'float' satisfies GridMode,
    bounds: {},
    growth: 'both',
    guides: true,
    debug: true,
  },
};

/** Scrolls vertically only: a fixed number of columns, and rows that grow. */
export const ScrollVertical: Story = {
  args: {
    items: testItems.slice(0, 4),
    layout: { items: { '0': { x: 0, y: 0 }, '1': { x: 1, y: 0 }, '2': { x: 0, y: 1 }, '3': { x: 1, y: 3 } } },
    mode: 'float' satisfies GridMode,
    scroll: 'y',
    initialScroll: 'start',
    bounds: { columns: 2 },
    guides: true,
    debug: true,
  },
};

/** Scrolls horizontally only: a fixed number of rows, and columns that grow in both directions. */
export const ScrollHorizontal: Story = {
  args: {
    items: testItems.slice(0, 4),
    layout: { items: { '0': { x: 0, y: 0 }, '1': { x: 1, y: 1 }, '2': { x: 2, y: 0 }, '3': { x: 4, y: 1 } } },
    mode: 'float' satisfies GridMode,
    scroll: 'x',
    growth: 'both',
    bounds: { maxRows: 2 },
    guides: true,
    debug: true,
  },
};

const guide = (canvasElement: HTMLElement, axis: 'cols' | 'rows', index: number): HTMLElement => {
  const element = canvasElement.querySelector<HTMLElement>(
    `[role="separator"][data-axis="${axis}"][data-index="${index}"]`,
  );
  if (!element) {
    throw new Error(`No ${axis} guide ${index}.`);
  }

  return element;
};

const guideSize = (canvasElement: HTMLElement, axis: 'cols' | 'rows', index: number): number =>
  Number(guide(canvasElement, axis, index).getAttribute('aria-valuenow'));

/** Press on the middle of a guide and move it by `distance` px along its axis; release unless told not to. */
const dragGuide = async (
  canvasElement: HTMLElement,
  axis: 'cols' | 'rows',
  index: number,
  distance: number,
  { release = true } = {},
) => {
  const element = guide(canvasElement, axis, index);
  const box = element.getBoundingClientRect();
  const from = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const to =
    axis === 'cols' ? { ...from, clientX: from.clientX + distance } : { ...from, clientY: from.clientY + distance };
  const pointer = { pointerId: 1, button: 0 };
  await fireEvent.pointerDown(element, { ...pointer, ...from });
  await fireEvent.pointerMove(element, { ...pointer, ...to });
  if (release) {
    await fireEvent.pointerUp(element, { ...pointer, ...to });
  }
};

export const GuidesTest: Story = {
  args: Guides.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 1)).toBe(cardDefaultInlineSize));
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    // Distance from the guide before column 1 to the guide after it: the column's width plus one gap.
    const columnExtent = () =>
      guide(canvasElement, 'cols', 1).getBoundingClientRect().left -
      guide(canvasElement, 'cols', 0).getBoundingClientRect().left;
    const initial = columnExtent();

    // 1. Dragging a column guide by 4rem widens that column by 4rem, and its guide moves with it.
    await dragGuide(canvasElement, 'cols', 1, 4 * rem);
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 1)).toBe(cardDefaultInlineSize + 4));
    await expect(guideSize(canvasElement, 'cols', 0)).toBe(cardDefaultInlineSize);
    await expect(columnExtent()).toBe(initial + 4 * rem);
    const before = columnExtent();

    // 2. A drag that ends with Escape restores the size it started from.
    await dragGuide(canvasElement, 'cols', 1, -6 * rem, { release: false });
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 1)).toBe(cardDefaultInlineSize - 2));
    await fireEvent.keyDown(guide(canvasElement, 'cols', 1), { key: 'Escape' });
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 1)).toBe(cardDefaultInlineSize + 4));
    await expect(columnExtent()).toBe(before);

    // 3. Arrow keys on a focused row guide nudge by 1rem, or by 4rem with Shift; size never drops below the minimum.
    guide(canvasElement, 'rows', 0).focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(guideSize(canvasElement, 'rows', 0)).toBe(cardDefaultInlineSize + 1));
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await waitFor(() => expect(guideSize(canvasElement, 'rows', 0)).toBe(cardDefaultInlineSize - 3));
  },
};

const cellAt = (canvasElement: HTMLElement, x: number, y: number): HTMLElement | null =>
  canvasElement.querySelector<HTMLElement>(`[data-cell="${x},${y}"]`);

const boardViewport = (canvasElement: HTMLElement): HTMLElement => {
  const element = canvasElement.querySelector<HTMLElement>('[data-dx-board-viewport]')?.parentElement;
  if (!element) {
    throw new Error('No board viewport.');
  }

  return element;
};

export const InfiniteTest: Story = {
  args: Infinite.args,
  play: async ({ canvasElement }) => {
    const origin = () => {
      const { left, top } = cellAt(canvasElement, 0, 0)!.getBoundingClientRect();
      return { left: Math.round(left), top: Math.round(top) };
    };

    // 1. Spare cells lie before the content, at negative coordinates.
    await waitFor(() => expect(cellAt(canvasElement, -2, -3)).not.toBeNull());
    await expect(cellAt(canvasElement, -3, -3)).toBeNull();

    // 2. Filling the corner cell adds more columns and rows before it, and what was on screen does not move.
    const viewport = boardViewport(canvasElement);
    viewport.scrollTo({ left: 40, top: 60 });
    const before = origin();
    const width = viewport.scrollWidth;
    await userEvent.click(within(cellAt(canvasElement, -2, -3)!).getByRole('button'));
    await waitFor(() => expect(cellAt(canvasElement, -4, -6)).not.toBeNull());
    await expect(viewport.scrollWidth).toBeGreaterThan(width);
    await expect(origin()).toEqual(before);

    // 3. Removing that tile keeps the added cells, so the view stays put.
    // `fireEvent`, because `userEvent` focuses the button and the browser would scroll to it.
    await fireEvent.click(within(canvasElement).getAllByRole('button', { name: 'Remove object' }).at(-1)!);
    await waitFor(() => expect(canvasElement).not.toHaveTextContent('Widget 4'));
    await expect(cellAt(canvasElement, -4, -6)).not.toBeNull();
    await expect(origin()).toEqual(before);

    // 4. Widening a column before cell 0 moves every later cell right.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    await dragGuide(canvasElement, 'cols', -1, 4 * rem);
    await waitFor(() => expect(guideSize(canvasElement, 'cols', -1)).toBe(cardDefaultInlineSize + 4));
    await expect(origin()).toEqual({ left: before.left + 4 * rem, top: before.top });
  },
};

export const ScrollVerticalTest: Story = {
  args: ScrollVertical.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cellAt(canvasElement, 1, 6)).not.toBeNull());
    await expect(cellAt(canvasElement, 2, 0)).toBeNull();
    await expect(getComputedStyle(boardViewport(canvasElement))).toMatchObject({
      overflowX: 'hidden',
      overflowY: 'auto',
    });
  },
};

export const ScrollHorizontalTest: Story = {
  args: ScrollHorizontal.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cellAt(canvasElement, -2, 1)).not.toBeNull());
    await expect(cellAt(canvasElement, 0, 2)).toBeNull();
    await expect(cellAt(canvasElement, 0, -1)).toBeNull();
    await expect(getComputedStyle(boardViewport(canvasElement))).toMatchObject({
      overflowX: 'auto',
      overflowY: 'hidden',
    });
  },
};

export const ReadonlyTest: Story = {
  args: { ...Guides.args, readonly: true, borders: false },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cellAt(canvasElement, 0, 0)).not.toBeNull());
    await expect(canvasElement.querySelectorAll('[role="separator"]')).toHaveLength(0);
    await expect(within(canvasElement).queryAllByRole('button', { name: /drag|resize/i })).toHaveLength(0);
    await expect(getComputedStyle(cellAt(canvasElement, 0, 0)!).borderTopWidth).toBe('0px');
  },
};

export const MapTest: Story = {
  args: Infinite.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(cellAt(canvasElement, -2, -3)).not.toBeNull());
    const viewport = boardViewport(canvasElement);
    const map = canvasElement.querySelector<HTMLElement>('[data-dx-board-map]')!;
    // Board px per map px; the map draws the whole scrollable board.
    const ratio = viewport.scrollWidth / map.clientWidth;
    const box = map.getBoundingClientRect();
    const pointer = { pointerId: 1, button: 0 };
    const at = (x: number, y: number) => ({ clientX: box.left + 1 + x / ratio, clientY: box.top + 1 + y / ratio });
    viewport.scrollTo({ left: 0, top: 0 });

    // 1. Dragging the outline moves the viewport by the same distance on the board, from where it was.
    await fireEvent.pointerDown(map, { ...pointer, ...at(50, 50) });
    await expect(viewport.scrollLeft).toBe(0);
    await fireEvent.pointerMove(map, { ...pointer, ...at(250, 350) });
    await expect(Math.abs(viewport.scrollLeft - 200)).toBeLessThanOrEqual(1);
    await expect(Math.abs(viewport.scrollTop - 300)).toBeLessThanOrEqual(1);

    // 2. Moving without a press does nothing.
    await fireEvent.pointerUp(map, { ...pointer, ...at(250, 350) });
    await fireEvent.pointerMove(map, { ...pointer, ...at(900, 900) });
    await expect(Math.abs(viewport.scrollLeft - 200)).toBeLessThanOrEqual(1);

    // 3. A press outside the outline centers the viewport there.
    viewport.scrollTo({ left: 0, top: 0 });
    const target = { x: viewport.clientWidth + 100, y: viewport.clientHeight + 100 };
    await fireEvent.pointerDown(map, { ...pointer, ...at(target.x, target.y) });
    await expect(Math.abs(viewport.scrollLeft + viewport.clientWidth / 2 - target.x)).toBeLessThanOrEqual(1);
    await expect(Math.abs(viewport.scrollTop + viewport.clientHeight / 2 - target.y)).toBeLessThanOrEqual(1);
    await fireEvent.pointerUp(map, { ...pointer, ...at(target.x, target.y) });
  },
};
