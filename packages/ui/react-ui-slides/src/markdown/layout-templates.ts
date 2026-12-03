//
// Copyright 2026 DXOS.org
//

import { type Template, type TemplateCell, type TemplateTrack, templateCellKey } from '../template/index.ts';
import { type BleedSide, type LayoutName } from './frontmatter.ts';
import { DEFAULT_REGION } from './regions.ts';

/** The canvas every layout is drawn on. */
const PAGE = { width: 2560, height: 1440 } as const;

/** The page's margins and the space between two regions, in `rem`: the slide theme's `px-40 py-16` and `gap-16`. */
const MARGIN = { x: 10, y: 4 } as const;
const GAP = 4;

/** Half the page, and a third of it less the gaps: the widths of a column that reaches the page's edge. */
const HALF = (PAGE.width / 16 - GAP) / 2;
const THIRD = Math.round(((PAGE.width / 16 - 2 * GAP) / 3) * 10_000) / 10_000;

const share: TemplateTrack = { unit: 'fr', value: 1 };
const gutter = (value: number): TemplateTrack => ({ unit: 'rem', value, role: 'gutter' });
const column = (value: number): TemplateTrack => ({ unit: 'rem', value });
const header = (value: number): TemplateTrack => ({ unit: 'rem', value, role: 'header' });

/** Larger headings for layouts that carry a single statement. */
const EMPHASIS = '[&_h1]:text-[184px] [&_h1]:leading-tight [&_h2]:text-[100px]';

/** A centred slide is a few large blocks (a mark, a name, a date), so they are spaced to be read apart. */
const APART = 'gap-32';

type Region = Pick<TemplateCell, 'col' | 'row'> &
  Partial<Pick<TemplateCell, 'colSpan' | 'rowSpan' | 'align' | 'justify' | 'classNames' | 'role'>>;

const page = (
  name: LayoutName,
  cols: TemplateTrack[],
  rows: TemplateTrack[],
  regions: Record<string, Region>,
): Template => ({
  name,
  ...PAGE,
  cols,
  rows,
  cells: Object.entries(regions).map(([region, { colSpan = 1, rowSpan = 1, ...cell }], index) => ({
    id: `cell-${index + 1}`,
    name: region,
    colSpan,
    rowSpan,
    ...cell,
  })),
});

const COLS = [gutter(MARGIN.x), share, gutter(MARGIN.x)];
const ROWS = [gutter(MARGIN.y), share, gutter(MARGIN.y)];
const TWO_COLS = [gutter(MARGIN.x), share, gutter(GAP), share, gutter(MARGIN.x)];
const THREE_COLS = [gutter(MARGIN.x), share, gutter(GAP), share, gutter(GAP), share, gutter(MARGIN.x)];

/** One region inside the page's margins. */
const single = (name: LayoutName, region: Omit<Region, 'col' | 'row'> = {}): Template =>
  page(name, COLS, ROWS, { default: { col: 1, row: 1, ...region } });

const centered = (name: LayoutName, classNames = APART): Template =>
  single(name, { align: 'center', justify: 'center', classNames });

const vertical = (name: LayoutName, classNames?: string): Template =>
  single(name, { align: 'center', ...(classNames !== undefined && { classNames }) });

/** A column read as its own block is centred in its half rather than hung from the top. */
const block = { align: 'center' } as const;

const twoCols = (bleed: BleedSide | undefined): Template => {
  switch (bleed) {
    case 'left':
      return page('two-cols', [column(HALF), gutter(GAP), share, gutter(MARGIN.x)], ROWS, {
        default: { col: 0, row: 0, rowSpan: 3, ...block },
        right: { col: 2, row: 1, ...block },
      });
    case 'right':
      return page('two-cols', [gutter(MARGIN.x), share, gutter(GAP), column(HALF)], ROWS, {
        default: { col: 1, row: 1, ...block },
        right: { col: 3, row: 0, rowSpan: 3, ...block },
      });
    default:
      return page('two-cols', TWO_COLS, ROWS, {
        default: { col: 1, row: 1, ...block },
        right: { col: 3, row: 1, ...block },
      });
  }
};

const threeCols = (bleed: BleedSide | undefined): Template => {
  switch (bleed) {
    case 'left':
      return page(
        'three-cols',
        [column(THIRD), gutter(GAP), column(THIRD), gutter(GAP), share, gutter(MARGIN.x)],
        ROWS,
        {
          default: { col: 0, row: 0, rowSpan: 3 },
          middle: { col: 2, row: 1 },
          right: { col: 4, row: 1 },
        },
      );
    case 'right':
      return page(
        'three-cols',
        [gutter(MARGIN.x), share, gutter(GAP), column(THIRD), gutter(GAP), column(THIRD)],
        ROWS,
        {
          default: { col: 1, row: 1 },
          middle: { col: 3, row: 1 },
          right: { col: 5, row: 0, rowSpan: 3 },
        },
      );
    default:
      return page('three-cols', THREE_COLS, ROWS, {
        default: { col: 1, row: 1 },
        middle: { col: 3, row: 1 },
        right: { col: 5, row: 1 },
      });
  }
};

/** The cell of a layout's template that the slide's `image:` fills, in place of anything the slide says. */
export const IMAGE_REGION = 'image';

const TEMPLATES: Partial<Record<LayoutName, Template>> = {
  'default': single('default'),
  'cover': vertical('cover', EMPHASIS),
  'center': centered('center'),
  'section': vertical('section', EMPHASIS),
  'intro': vertical('intro'),
  'end': centered('end', `${APART} uppercase tracking-widest`),
  'fact': centered('fact', `${APART} ${EMPHASIS}`),
  'statement': centered('statement', `${APART} ${EMPHASIS}`),
  'quote': vertical('quote', '[&_blockquote]:text-[96px]'),
  // A template's rows are sized by the template, never by what they hold, so the title has a row of one line.
  'two-cols-header': page(
    'two-cols-header',
    TWO_COLS,
    [gutter(MARGIN.y), header(8), gutter(2), share, gutter(MARGIN.y)],
    {
      default: { col: 1, row: 1, colSpan: 3 },
      left: { col: 1, row: 3 },
      right: { col: 3, row: 3 },
    },
  ),
  'two-by-two': page('two-by-two', TWO_COLS, [gutter(MARGIN.y), share, gutter(3), share, gutter(MARGIN.y)], {
    'default': { col: 1, row: 1 },
    'right': { col: 3, row: 1 },
    'bottom-left': { col: 1, row: 3 },
    'bottom-right': { col: 3, row: 3 },
  }),
  // The picture is painted behind the slide; what is said over it stands above the scrim that keeps it readable.
  'image': single('image', { classNames: 'relative' }),
  'image-left': page('image-left', [column(PAGE.width / 32), gutter(MARGIN.x), share, gutter(MARGIN.x)], ROWS, {
    [IMAGE_REGION]: { col: 0, row: 0, rowSpan: 3 },
    default: { col: 2, row: 1, ...block },
  }),
  'image-right': page('image-right', [gutter(MARGIN.x), share, gutter(MARGIN.x), column(PAGE.width / 32)], ROWS, {
    default: { col: 1, row: 1, ...block },
    [IMAGE_REGION]: { col: 3, row: 0, rowSpan: 3 },
  }),
  'full': page('full', [share], [share], { default: { col: 0, row: 0 } }),
};

/**
 * The template a named layout is: its regions are the layout's slots, and the page's margins and the gaps between
 * regions are tracks of their own. `bleed:` moves a column's tracks to the page's edge. `none` has no template, since
 * it lays nothing out.
 */
export const layoutTemplate = (layout: LayoutName, bleed?: BleedSide): Template | undefined => {
  switch (layout) {
    case 'two-cols':
      return twoCols(bleed);
    case 'three-cols':
      return threeCols(bleed);
    default:
      return TEMPLATES[layout];
  }
};

/** A card that is all a region holds takes the region's height, as a card in a row of cards does. */
const FILL = '[&>article:only-child]:grow';

export type GridTemplateOptions = {
  name: string;
  /** The share of the page's width each column takes, and of its height each row. */
  cols: readonly number[];
  rows: readonly number[];
  /** The height of a row above the grid for the slide's title, in `rem`; left out, the grid starts at the margin. */
  title?: number;
  /** The space between two cells, in `rem`. */
  gap?: number;
  /**
   * The height of the grid, in `rem`, where it does not fill the page: it then stands in the middle of the space
   * under the title, as a row of cards no taller than what they hold does.
   */
  block?: number;
  /** Where content stands down a cell of the grid. */
  align?: TemplateCell['align'];
  /** Whether a card alone in a cell takes the cell's height. */
  fill?: boolean;
};

/** The name of a grid's cell: its column's letter and its row's number, as a spreadsheet names one (`b2`). */
export const gridCellName = (col: number, row: number): string => `${String.fromCharCode(97 + col)}${row + 1}`;

/**
 * A page of even cells inside the slide's margins, under a title row where one is asked for: the page a slide that
 * lists like things (cards, a table of points) is written on. The title's cell is `default`, so the slide's heading
 * needs no marker; the grid's cells are named by {@link gridCellName}.
 */
export const gridTemplate = ({
  name,
  cols,
  rows,
  title,
  gap = GAP,
  block,
  align,
  fill,
}: GridTemplateOptions): Template => {
  const spaced = (tracks: readonly TemplateTrack[]): TemplateTrack[] =>
    tracks.flatMap((track, index) => [...(index > 0 ? [gutter(gap)] : []), track]);
  const shares = (values: readonly number[]): TemplateTrack[] => values.map((value) => ({ unit: 'fr', value }));
  // A grid of a stated height is rows of that height's shares, between two tracks that share what is left.
  const total = rows.reduce((sum, value) => sum + value, 0);
  const sized = (height: number): TemplateTrack[] =>
    rows.map((value) => column(Math.round(((height - gap * (rows.length - 1)) * value * 10_000) / total) / 10_000));
  const above = (title === undefined ? 1 : 3) + (block === undefined ? 0 : 1);
  const classNames = fill ? FILL : undefined;
  return {
    name,
    ...PAGE,
    cols: [gutter(MARGIN.x), ...spaced(shares(cols)), gutter(MARGIN.x)],
    rows: [
      gutter(MARGIN.y),
      ...(title === undefined ? [] : [header(title), gutter(gap / 2)]),
      ...(block === undefined ? spaced(shares(rows)) : [share, ...spaced(sized(block)), share]),
      gutter(MARGIN.y),
    ],
    cells: [
      ...(title === undefined
        ? []
        : [{ id: 'title', name: DEFAULT_REGION, col: 1, row: 1, colSpan: cols.length * 2 - 1, rowSpan: 1 }]),
      ...rows.flatMap((_, row) =>
        cols.map((_, col) => ({
          id: gridCellName(col, row),
          col: 1 + col * 2,
          row: above + row * 2,
          colSpan: 1,
          rowSpan: 1,
          ...(align !== undefined && { align }),
          ...(classNames !== undefined && { classNames }),
        })),
      ),
    ],
  };
};

/**
 * What a slide says, by the cells of its layout's template: `::left::` is the first region's on a layout whose first
 * region has no name of its own to write, as Slidev's `two-cols` has it.
 */
export const layoutRegions = <T extends { keys: readonly string[] }>(
  template: Template,
  regions: readonly T[],
): T[] => {
  const keys = template.cells.map(templateCellKey);
  const aliased = !keys.includes('left') && keys.includes(DEFAULT_REGION);
  return regions.map((region) => ({
    ...region,
    keys: region.keys.map((key) => (aliased && key === 'left' ? DEFAULT_REGION : key)),
  }));
};
