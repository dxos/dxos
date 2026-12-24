//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useRef, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { Dnd } from '@dxos/react-ui-dnd';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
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
const TileContent = ({ item, editable }: { item: TestItem; editable?: boolean }) => (
  <UiLayout.Flex column gap='xs' classNames='px-2 pb-2 min-w-0'>
    {item.subtitle && <Card.Text truncate>{item.subtitle}</Card.Text>}
    {item.description && (
      <Card.Text variant='muted' lines={3}>
        {item.description}
      </Card.Text>
    )}
    {editable && <Input.Root aria-label='Note' placeholder='Note' />}
  </UiLayout.Flex>
);

const nestedLayout: Layout = { items: { '0': { x: 0, y: 0 }, '1': { x: 1, y: 0 } } };

const NestedBoard = () => {
  const selection = Hooks.useSelectionModel({ mode: 'multi' });
  return (
    <div data-testid='nested' className='size-full'>
      <Board.Root
        layout={nestedLayout}
        bounds={{ columns: 2, rows: 1 }}
        cellSize={{ width: 8, height: 8 }}
        selection={selection}
        keyboard
        onTracksChange={() => {}}
      >
        <Board.Container>
          <Board.Viewport>
            <Board.Guides />
            <Board.Content>
              {testItems.slice(0, 2).map((item) => (
                <Board.Cell key={item.id} item={item} layout={nestedLayout.items[item.id]} title={item.title} />
              ))}
            </Board.Content>
          </Board.Viewport>
        </Board.Container>
      </Board.Root>
    </div>
  );
};

type StoryArgs = Omit<BoardRootProps, 'selection'> & {
  /** Give the board a selection model of this mode; without one a tile only takes focus. */
  selectionMode?: Hooks.SelectionMode;
  items: TestItem[];
  /** Hold the track sizes in story state and let the guides change them. */
  guides?: boolean;
  /** Outline the grid's cells. */
  borders?: boolean;
  /** Put a text field in each tile, for keys that go into a tile's content. */
  editable?: boolean;
  /** Ids of tiles the story keeps when asked to delete them, as a host that declines would. */
  undeletable?: string[];
  /** Delete only once `Delete now` is pressed, as a host that asks or writes elsewhere first would. */
  deferDelete?: boolean;
  /** Put a board of its own, with the same tile ids, in the first tile. */
  nested?: boolean;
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
  editable,
  selectionMode,
  undeletable,
  deferDelete,
  nested,
  ...props
}: StoryArgs) => {
  const [items, setItems] = useState(itemsProp ?? testItems);
  const [layout, setLayout] = useState<Layout>(layoutProp ?? defaultLayout);
  const [tracks, setTracks] = useState<TrackSizes | undefined>(tracksProp);
  const [zoom, setZoom] = useState(zoomProp ?? 1);
  const controller = useRef<BoardController>(null);

  // Center the newly-selected cell (a story-level choice — the component itself doesn't move on select). Not among
  // keys, where the focused tile decides what is in view.
  const handleSelect = useCallback(
    (next: ReadonlySet<string>) => {
      const id = next.values().next().value;
      if (id && !props.keyboard) {
        controller.current?.center(id);
      }
    },
    [props.keyboard],
  );
  const selection = Hooks.useSelectionModel({ mode: selectionMode ?? 'single', onSelect: handleSelect });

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

  const [deferred, setDeferred] = useState<TestItem[]>([]);
  const deleteItem = useCallback((id: string) => {
    setItems((items) => items.filter((item) => item.id !== id));
    setLayout((layout) => {
      const { [id]: _removed, ...rest } = layout.items;
      return { ...layout, items: rest };
    });
  }, []);
  const handleDelete = useCallback<NonNullable<BoardRootProps['onDelete']>>(
    (id: string) => {
      if (deferDelete) {
        const item = items.find((item) => item.id === id);
        setDeferred((deferred) => (!item || deferred.includes(item) ? deferred : [...deferred, item]));
      } else if (!undeletable?.includes(id)) {
        deleteItem(id);
      }
    },
    [items, deferDelete, undeletable, deleteItem],
  );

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
        selection={selectionMode && selection}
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
              {deferDelete && (
                <Button.Root
                  // Leaves focus where it is.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    const [next, ...rest] = deferred;
                    setDeferred(rest);
                    // A new tile may have its id by now.
                    if (items.includes(next)) {
                      deleteItem(next.id);
                    }
                  }}
                >
                  Delete now
                </Button.Root>
              )}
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
                        {nested && item.id === items[0].id ? (
                          <NestedBoard />
                        ) : item.image ? (
                          <img src={item.image} alt='' className='size-full object-cover' />
                        ) : (
                          <TileContent item={item} editable={editable} />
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

/** Single-select: a click selects a card in place of the last one; Cmd/Ctrl-click clears it. */
export const SingleSelect: Story = {
  args: {
    items: testItems,
    layout: defaultLayout,
    mode: 'float' satisfies GridMode,
    selectionMode: 'single',
    debug: true,
  },
};

/** Multi-select: a click selects only that card, Shift-click adds one, and Cmd/Ctrl-click adds or removes one. */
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

/**
 * Keys on the working canvas. Tab to the board or click a tile, then: arrows move between tiles, and scroll on where
 * there is none; a click selects, Space or Cmd/Ctrl-click toggles, Shift-click or Shift+Arrow extends and Cmd/Ctrl+A selects all; Enter or a double-click goes into a tile and Escape comes back, then clears; Alt+Arrow moves a tile and
 * Alt+Shift+Arrow resizes it; Delete removes. Shift+Tab goes to the guides of the tile's column and row.
 */
export const Keyboard: Story = {
  args: {
    ...Infinite.args,
    selectionMode: 'multi',
    keyboard: true,
    editable: true,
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

    // 4. A drag changes its own track only: a change the host makes to another meanwhile stays.
    await dragGuide(canvasElement, 'cols', 0, 2 * rem, { release: false });
    await fireEvent.keyDown(guide(canvasElement, 'rows', 0), { key: 'ArrowDown' });
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 0), { pointerId: 1, button: 0 });
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 0)).toBe(cardDefaultInlineSize + 2));
    await expect(guideSize(canvasElement, 'rows', 0)).toBe(cardDefaultInlineSize - 2);

    // 5. Escape also stops the scrolling that a drag near the edge started.
    const viewport = boardViewport(canvasElement);
    viewport.scrollTo({ left: 0, top: 0 });
    const right = viewport.getBoundingClientRect().right;
    await dragGuide(canvasElement, 'cols', 0, 2 * rem, { release: false });
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 0), { pointerId: 1, clientX: right - 5, clientY: 300 });
    await waitFor(() => expect(viewport.scrollLeft).toBeGreaterThan(20));
    await fireEvent.keyDown(guide(canvasElement, 'cols', 0), { key: 'Escape' });
    await frames(3);
    const stopped = viewport.scrollLeft;
    await frames(10);
    await expect(viewport.scrollLeft).toBe(stopped);
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 0), { pointerId: 1, button: 0 });

    // 6. A drag belongs to the pointer that started it: a second one on the guide neither takes it over nor ends it.
    const size = guideSize(canvasElement, 'cols', 1);
    await dragGuide(canvasElement, 'cols', 1, 3 * rem, { release: false });
    const second = { pointerId: 2, button: 0, clientX: 0, clientY: 300 };
    await fireEvent.pointerDown(guide(canvasElement, 'cols', 1), second);
    await fireEvent.pointerMove(guide(canvasElement, 'cols', 1), second);
    await fireEvent.pointerCancel(guide(canvasElement, 'cols', 1), second);
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 1), second);
    await expect(guide(canvasElement, 'cols', 1)).toHaveAttribute('data-dragging');
    await expect(guideSize(canvasElement, 'cols', 1)).toBe(size + 3);
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 1), { pointerId: 1, button: 0 });
    await waitFor(() => expect(guide(canvasElement, 'cols', 1)).not.toHaveAttribute('data-dragging'));
    await expect(guideSize(canvasElement, 'cols', 1)).toBe(size + 3);

    // 7. One drag at a time on the board: a second pointer on another guide leaves the first one's preview in place.
    const extent = columnExtent();
    const otherSize = guideSize(canvasElement, 'cols', 0);
    await dragGuide(canvasElement, 'cols', 1, 2 * rem, { release: false });
    const other = guide(canvasElement, 'cols', 0);
    // The browser knows no pointer 2 to capture.
    other.setPointerCapture = () => {};
    await fireEvent.pointerDown(other, second);
    await fireEvent.pointerMove(other, { ...second, clientX: 3 * rem });
    await expect(columnExtent()).toBe(extent + 2 * rem);
    await fireEvent.pointerUp(other, { ...second, clientX: 3 * rem });
    await expect(columnExtent()).toBe(extent + 2 * rem);
    await expect(guideSize(canvasElement, 'cols', 0)).toBe(otherSize);
    await fireEvent.pointerUp(guide(canvasElement, 'cols', 1), { pointerId: 1, button: 0 });
    await waitFor(() => expect(guideSize(canvasElement, 'cols', 1)).toBe(size + 5));
  },
};

const frames = async (count: number) => {
  for (let frame = 0; frame < count; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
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
    // Another pointer on the map neither takes the drag over nor ends it.
    await fireEvent.pointerUp(map, { pointerId: 2, button: 0, ...at(900, 900) });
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

    // 4. The outline still marks the viewport after a track before cell 0 changes size, which scrolls nothing.
    const outline = map.querySelector<HTMLElement>('[data-dx-board-map-viewport]')!;
    const expected = () => (viewport.scrollLeft / viewport.scrollWidth) * map.clientWidth;
    await waitFor(() => expect(Math.abs(outline.offsetLeft - expected())).toBeLessThanOrEqual(1));
    const width = viewport.scrollWidth;
    await fireEvent.keyDown(guide(canvasElement, 'cols', -1), { key: 'ArrowRight', shiftKey: true });
    await waitFor(() => expect(viewport.scrollWidth).toBeGreaterThan(width));
    await frames(3);
    await expect(Math.abs(outline.offsetLeft - expected())).toBeLessThanOrEqual(1);
  },
};

const tile = (canvasElement: HTMLElement, id: string): HTMLElement | null =>
  canvasElement.querySelector<HTMLElement>(`[data-dx-board-tile="${id}"]`);

const selectedTiles = (canvasElement: HTMLElement): string[] =>
  [...canvasElement.querySelectorAll('[data-dx-board-tile][aria-selected="true"]')].map(
    (element) => element.getAttribute('data-dx-board-tile') ?? '',
  );

/** The tile's focus or selection edge, as drawn. */
const edge = (canvasElement: HTMLElement, id: string): string =>
  getComputedStyle(tile(canvasElement, id)!, '::after').boxShadow;

/** The tile's place in cells, from the backdrop cell under its top-left corner. */
const cellOf = (canvasElement: HTMLElement, id: string): string | undefined => {
  const box = tile(canvasElement, id)?.getBoundingClientRect();
  return [...canvasElement.querySelectorAll('[data-cell]')]
    .find((element) => {
      const cell = element.getBoundingClientRect();
      return box && Math.abs(cell.left - box.left) < 1 && Math.abs(cell.top - box.top) < 1;
    })
    ?.getAttribute('data-cell')
    ?.toString();
};

const inView = (canvasElement: HTMLElement, id: string): boolean => {
  const box = tile(canvasElement, id)!.getBoundingClientRect();
  const view = boardViewport(canvasElement).getBoundingClientRect();
  return box.left >= view.left && box.right <= view.right && box.top >= view.top && box.bottom <= view.bottom;
};

export const KeyboardTest: Story = {
  args: Keyboard.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());

    // 1. Tab enters the board at its first tile, past the backdrop's buttons and the guides. Leaving it cannot be tested
    // here: `userEvent.tab` moves on from the element that had focus, not from where the board parked it.
    within(canvasElement).getByRole('button', { name: 'Center board' }).focus();
    await userEvent.tab();
    await expect(tile(canvasElement, '0')).toHaveFocus();

    // 2. Arrows move to the tile in that direction, and do not select.
    await userEvent.keyboard('{ArrowRight}');
    await expect(tile(canvasElement, '1')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(tile(canvasElement, '2')).toHaveFocus();
    // Tile 0 is in line with tile 2, but tile 1 is in a column between them.
    await userEvent.keyboard('{ArrowLeft}');
    await expect(tile(canvasElement, '1')).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(tile(canvasElement, '0')).toHaveFocus();
    // Nothing is below tile 1, so to the next row that has a tile; nothing is below tile 2 at all.
    await userEvent.keyboard('{ArrowRight}{ArrowDown}');
    await expect(tile(canvasElement, '2')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(tile(canvasElement, '2')).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowDown}');
    await expect(tile(canvasElement, '3')).toHaveFocus();
    await expect(selectedTiles(canvasElement)).toEqual([]);

    // 3. Space toggles, Shift+Arrow extends, the command key with A selects all, and Escape clears.
    await userEvent.keyboard(' ');
    await expect(selectedTiles(canvasElement)).toEqual(['3']);
    // A tile both selected and focused shows the selected edge alone; focused only, a different one.
    const selectedEdge = edge(canvasElement, '3');
    await expect(getComputedStyle(tile(canvasElement, '3')!).outlineStyle).toBe('none');
    await userEvent.keyboard(' ');
    await expect(selectedTiles(canvasElement)).toEqual([]);
    await expect(edge(canvasElement, '3')).not.toBe(selectedEdge);
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await expect(tile(canvasElement, '0')).toHaveFocus();
    await expect(selectedTiles(canvasElement)).toEqual(['0', '3']);
    await userEvent.keyboard('{Meta>}a{/Meta}');
    await expect(selectedTiles(canvasElement)).toEqual(['0', '1', '2', '3']);
    await userEvent.keyboard('{Escape}');
    await expect(selectedTiles(canvasElement)).toEqual([]);

    // 4. Enter goes into the tile's content, whose keys are then its own, and Escape comes back to the tile.
    const note = within(tile(canvasElement, '0')!).getByRole('textbox', { name: 'Note' });
    await userEvent.keyboard('{Enter}');
    await expect(note).toHaveFocus();
    await userEvent.keyboard('a b{Backspace}{ArrowRight}');
    await expect(note).toHaveValue('a ');
    await expect(note).toHaveFocus();
    await expect(selectedTiles(canvasElement)).toEqual([]);
    await userEvent.keyboard('{Escape}');
    await expect(tile(canvasElement, '0')).toHaveFocus();

    // 5. Alt+Arrow moves the tile by a cell and Alt+Shift+Arrow resizes it; it keeps focus and stays in view.
    await userEvent.keyboard('{ArrowDown}{Alt>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Alt}');
    await waitFor(() => expect(cellOf(canvasElement, '3')).toBe('-3,2'));
    await expect(tile(canvasElement, '3')).toHaveFocus();
    await waitFor(() => expect(inView(canvasElement, '3')).toBe(true));
    const width = tile(canvasElement, '3')!.getBoundingClientRect().width;
    await userEvent.keyboard('{Alt>}{Shift>}{ArrowRight}{/Shift}{/Alt}');
    await waitFor(() => expect(tile(canvasElement, '3')!.getBoundingClientRect().width).toBeGreaterThan(width * 2));
    await userEvent.keyboard('{Alt>}{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}{/Alt}');
    await waitFor(() => expect(tile(canvasElement, '3')!.getBoundingClientRect().width).toBe(width));

    // 6. Shift+Tab goes to the guides of the tile's row, then of its column, and Tab comes back.
    await userEvent.tab({ shift: true });
    await expect(guide(canvasElement, 'rows', 2)).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(guide(canvasElement, 'cols', -3)).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await expect(tile(canvasElement, '3')).toHaveFocus();

    // 7. Delete removes the focused tile, and the nearest one left takes focus.
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(tile(canvasElement, '3')).toBeNull());
    await expect(tile(canvasElement, '0')).toHaveFocus();

    // 8. With no tile ahead, an arrow keeps focus and scrolls on by a cell, up to the last one.
    const viewport = boardViewport(canvasElement);
    const cellInView = (x: number, y: number) => {
      const box = cellAt(canvasElement, x, y)!.getBoundingClientRect();
      const view = viewport.getBoundingClientRect();
      return box.left >= view.left - 1 && box.right <= view.right + 1;
    };
    await waitFor(() => expect(inView(canvasElement, '0')).toBe(true));
    await expect(cellInView(-2, 0)).toBe(false);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await waitFor(() => expect(cellInView(-2, 0)).toBe(true));
    await expect(tile(canvasElement, '0')).toHaveFocus();

    // 9. A click focuses a tile and scrolls it into view, and selects it; Shift-click adds.
    await waitFor(() => expect(inView(canvasElement, '1')).toBe(false));
    await userEvent.click(tile(canvasElement, '1')!);
    await expect(tile(canvasElement, '1')).toHaveFocus();
    await waitFor(() => expect(inView(canvasElement, '1')).toBe(true));
    await expect(selectedTiles(canvasElement)).toEqual(['1']);
    // The drag handle is a button, but pressing it focuses its tile.
    const handle = within(tile(canvasElement, '2')!).getByRole('button', { name: /drag/i });
    await userEvent.click(handle);
    await expect(tile(canvasElement, '2')).toHaveFocus();
    await expect(selectedTiles(canvasElement)).toEqual(['2']);
    await fireEvent.click(tile(canvasElement, '1')!, { shiftKey: true });
    await expect(selectedTiles(canvasElement)).toEqual(['1', '2']);

    // 10. Delete removes the whole selection.
    tile(canvasElement, '1')!.focus();
    await userEvent.keyboard('{Backspace}');
    await waitFor(() => expect(tile(canvasElement, '2')).toBeNull());
    await expect(tile(canvasElement, '1')).toBeNull();
    await expect(tile(canvasElement, '0')).toHaveFocus();
  },
};

/** A tile the host keeps stays selected and focused, so that a second Delete asks for it again and for no other. */
export const DeleteDeclinedTest: Story = {
  args: { ...Keyboard.args, undeletable: ['1'] },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '1')).not.toBeNull());
    await userEvent.click(tile(canvasElement, '1')!);
    await userEvent.keyboard('{Delete}{Delete}');
    await frames(3);
    await expect(tile(canvasElement, '1')).toHaveFocus();
    await expect(selectedTiles(canvasElement)).toEqual(['1']);
    await expect(canvasElement.querySelectorAll('[data-dx-board-tile]')).toHaveLength(4);

    // Of a selection, only what the host removed leaves it.
    await fireEvent.click(tile(canvasElement, '2')!, { shiftKey: true });
    tile(canvasElement, '2')!.focus();
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(tile(canvasElement, '2')).toBeNull());
    await expect(selectedTiles(canvasElement)).toEqual(['1']);
    await expect(tile(canvasElement, '1')).toHaveFocus();
  },
};

/** An item that the layout places but the host does not render cannot be seen, so no key acts on it. */
export const UnrenderedTest: Story = {
  args: {
    ...Keyboard.args,
    layout: { items: { ...Keyboard.args.layout.items, unrendered: { x: 2, y: 1 } } },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    // The map draws the layout: a box for each item, and the outline.
    const map = canvasElement.querySelector<HTMLElement>('[data-dx-board-map]')!;
    await expect(map.children).toHaveLength(6);

    // It is right below tile 1; the arrow goes on to the next tile there is.
    tile(canvasElement, '1')!.focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(tile(canvasElement, '2')).toHaveFocus();

    // Selecting and deleting everything leaves it.
    await userEvent.keyboard('{Meta>}a{/Meta}{Delete}');
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-dx-board-tile]')).toHaveLength(0));
    await frames(3);
    await expect(map.children).toHaveLength(2);
  },
};

/** Requests a host completes later, one by one, are each followed up, whichever tile has focus by then. */
export const DeleteLaterTest: Story = {
  args: { ...Keyboard.args, deferDelete: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    const deleteNow = () => fireEvent.click(within(canvasElement).getByRole('button', { name: 'Delete now' }));
    await userEvent.click(tile(canvasElement, '1')!);
    await userEvent.keyboard('{Delete}');
    await userEvent.click(tile(canvasElement, '3')!);
    await userEvent.keyboard('{Delete}{Delete}');
    await userEvent.click(tile(canvasElement, '1')!);

    // The first tile, selected and focused again meanwhile, goes: neither stays with it.
    await deleteNow();
    await waitFor(() => expect(tile(canvasElement, '1')).toBeNull());
    await expect(document.activeElement?.hasAttribute('data-dx-board-tile')).toBe(true);
    await fireEvent.click(tile(canvasElement, '3')!, { metaKey: true });
    await expect(selectedTiles(canvasElement)).toEqual(['3']);
    // Tile 3 goes without focus, which stays.
    tile(canvasElement, '0')!.focus();
    await deleteNow();
    await waitFor(() => expect(tile(canvasElement, '3')).toBeNull());
    await expect(tile(canvasElement, '0')).toHaveFocus();
    // It was asked for twice; the new tile that takes its id is not the one that was meant.
    await fireEvent.click(within(canvasElement).getAllByRole('button', { name: 'Add object' })[0]);
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    await deleteNow();
    await frames(3);
    await expect(tile(canvasElement, '3')).not.toBeNull();
  },
};

/** A selected tile removed by its own button leaves the selection, so that a new tile with its id is not selected. */
export const DeleteButtonTest: Story = {
  args: Keyboard.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    await userEvent.click(tile(canvasElement, '0')!);
    await fireEvent.click(tile(canvasElement, '3')!, { metaKey: true });
    await expect(selectedTiles(canvasElement)).toEqual(['0', '3']);
    await fireEvent.click(within(tile(canvasElement, '3')!).getByRole('button', { name: 'Remove object' }));
    await waitFor(() => expect(tile(canvasElement, '3')).toBeNull());
    await fireEvent.click(within(canvasElement).getAllByRole('button', { name: 'Add object' })[0]);
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    await expect(selectedTiles(canvasElement)).toEqual(['0']);
  },
};

/** Holding Delete asks once: the tile that takes focus next was not chosen. */
export const DeleteHeldTest: Story = {
  args: Keyboard.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    const press = (repeat: boolean) => fireEvent.keyDown(document.activeElement!, { key: 'Delete', repeat });
    const count = () => canvasElement.querySelectorAll('[data-dx-board-tile]').length;
    tile(canvasElement, '1')!.focus();
    await press(false);
    await waitFor(() => expect(count()).toBe(3));
    await press(true);
    await press(true);
    await frames(3);
    await expect(count()).toBe(3);
    await expect(document.activeElement?.hasAttribute('data-dx-board-tile')).toBe(true);
    await press(false);
    await waitFor(() => expect(count()).toBe(2));
  },
};

/** A board in a tile keeps its keys and clicks, though its tiles have the same ids as the outer board's. */
export const NestedTest: Story = {
  args: { ...Keyboard.args, nested: true },
  play: async ({ canvasElement }) => {
    const nested = await within(canvasElement).findByTestId('nested');
    const outer = () => selectedTiles(canvasElement).length - selectedTiles(nested).length;
    tile(canvasElement, '0')!.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(tile(nested, '0')!);
    await expect(tile(nested, '0')).toHaveFocus();
    await expect(selectedTiles(nested)).toEqual(['0']);
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await expect(tile(nested, '1')).toHaveFocus();
    await expect(selectedTiles(nested)).toEqual(['0', '1']);
    await expect(outer()).toBe(0);
    // Tab goes between the inner tile and its guides, and the outer board does not take it back.
    await userEvent.tab({ shift: true });
    await expect(guide(nested, 'rows', 0)).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(guide(nested, 'cols', 1)).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await expect(tile(nested, '1')).toHaveFocus();
  },
};

/** A resize or a move that changes nothing asks for no scroll, so a later push of the tile does not scroll to it. */
export const RevealTest: Story = {
  args: { ...Keyboard.args, growth: 'end' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '3')).not.toBeNull());
    tile(canvasElement, '3')!.focus();
    // The first press writes down the size of 1 that the layout left out; the second changes nothing at all.
    await userEvent.keyboard('{Alt>}{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}{ArrowLeft}{ArrowLeft}{/Alt}');
    const viewport = boardViewport(canvasElement);
    viewport.scrollTo({ left: 0, top: 0 });
    await frames(2);
    // Moving tile 0 down pushes tile 3, which is then below the view.
    tile(canvasElement, '0')!.focus({ preventScroll: true });
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(cellOf(canvasElement, '3')).toBe('0,3'));
    await waitFor(() => expect(inView(canvasElement, '0')).toBe(true));
    await frames(40);
    await expect(inView(canvasElement, '3')).toBe(false);
  },
};

/** A host that answers every change with its own layout, and moves the tile itself later. */
const DeclinedStory = () => {
  const [layout, setLayout] = useState<Layout>({ items: { '0': { x: 0, y: 0 }, '1': { x: 0, y: 4 } } });
  return (
    <Dnd.Root>
      <Board.Root
        layout={layout}
        mode='float'
        bounds={{ columns: 1 }}
        scroll='y'
        initialScroll='start'
        keyboard
        onChange={() => setLayout((layout) => ({ ...layout }))}
      >
        <Panel.Root>
          <Panel.Header>
            <Toolbar.Root>
              <Button.Root onClick={() => setLayout({ items: { ...layout.items, '1': { x: 0, y: 5 } } })}>
                Move tile
              </Button.Root>
            </Toolbar.Root>
          </Panel.Header>
          <Panel.Body asChild>
            <Board.Container>
              <Board.Viewport>
                <Board.Backdrop />
                <Board.Content>
                  {testItems.slice(0, 2).map((item) => (
                    <Board.Cell key={item.id} item={item} layout={layout.items[item.id]} title={item.title} />
                  ))}
                </Board.Content>
              </Board.Viewport>
            </Board.Container>
          </Panel.Body>
        </Panel.Root>
      </Board.Root>
    </Dnd.Root>
  );
};

/** A move the host declined asks for no scroll when the host later puts the tile there by itself. */
export const RevealDeclinedTest: Story = {
  args: Keyboard.args,
  render: DeclinedStory,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '1')).not.toBeNull());
    tile(canvasElement, '1')!.focus();
    await waitFor(() => expect(inView(canvasElement, '1')).toBe(true));
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await frames(40);
    await expect(cellOf(canvasElement, '1')).toBe('0,4');
    const viewport = boardViewport(canvasElement);
    viewport.scrollTo({ top: 0 });
    await frames(2);
    await fireEvent.click(within(canvasElement).getByRole('button', { name: 'Move tile' }));
    await waitFor(() => expect(cellOf(canvasElement, '1')).toBe('0,5'));
    await frames(40);
    await expect(viewport.scrollTop).toBe(0);
  },
};

/** Without a selection model a tile only takes focus, by click or by key, with the neutral edge. */
export const FocusOnlyTest: Story = {
  args: { ...Keyboard.args, selectionMode: undefined },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '0')).not.toBeNull());
    const rest = edge(canvasElement, '0');
    await userEvent.click(tile(canvasElement, '0')!);
    await expect(tile(canvasElement, '0')).toHaveFocus();
    await expect(edge(canvasElement, '0')).not.toBe(rest);
    await userEvent.keyboard(' {Shift>}{ArrowRight}{/Shift}{Meta>}a{/Meta}');
    await expect(tile(canvasElement, '1')).toHaveFocus();
    await expect(canvasElement.querySelectorAll('[data-dx-board-tile][aria-selected]')).toHaveLength(0);
    await expect(tile(canvasElement, '0')).toHaveAttribute('role', 'listitem');
  },
};

/** Without `keyboard`, a selectable tile stays a button of its own and the arrow keys do nothing. */
export const PointerSelectTest: Story = {
  args: MultiSelect.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tile(canvasElement, '0')).not.toBeNull());
    await fireEvent.click(tile(canvasElement, '0')!);
    await expect(selectedTiles(canvasElement)).toEqual(['0']);
    await fireEvent.click(tile(canvasElement, '1')!, { shiftKey: true });
    await expect(selectedTiles(canvasElement)).toEqual(['0', '1']);
    await fireEvent.click(tile(canvasElement, '1')!);
    await expect(selectedTiles(canvasElement)).toEqual(['1']);
    await fireEvent.click(tile(canvasElement, '1')!, { metaKey: true });
    await expect(selectedTiles(canvasElement)).toEqual([]);
    tile(canvasElement, '0')!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(tile(canvasElement, '0')).toHaveFocus();
    await expect(tile(canvasElement, '0')).toHaveAttribute('role', 'button');
  },
};
