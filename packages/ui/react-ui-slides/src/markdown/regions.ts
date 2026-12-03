//
// Copyright 2026 DXOS.org
//

import {
  type Grid,
  type GridCell,
  type GridPath,
  type Placement,
  gridCellKey,
  placementsOverlap,
  sameGridPath,
} from '@dxos/react-ui-grid-layout/model';

import { type TemplateRegion, templateRegions } from '../template/index.ts';
import { regionMarkers } from './parse.ts';
import { slideTokens } from './tokens.ts';

/** The marker that starts the region of `keys`. */
export const regionMarker = (keys: readonly string[]): string => `::${keys.join('+')}::`;

/** What a slide says for some cells of its template; with no keys, what it says before its first marker. */
export type SlideRegion = { keys: readonly string[]; content: string };

/** A slide's markdown in the parts a template places: the text of `frontmatter` and `notes` is kept as written. */
export type SlideRegions = { frontmatter: string; regions: readonly SlideRegion[]; notes: string };

const sameKeys = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((key) => b.includes(key));

const joinContent = (parts: readonly string[]): string => parts.filter((part) => part.length > 0).join('\n\n');

/**
 * `text` without the blank lines around it, which are its marker's and not the region's. The indentation of its
 * first line is its own: four spaces make it code.
 */
export const trimBlankLines = (text: string): string => text.replace(/^(?:[ \t]*\n)+|\s+$/g, '');

/**
 * Splits a slide's markdown at its region markers. The text before the first marker is the region with no keys, which
 * is always first; regions that name the same cells are read as one, in the order written. A marker is one the slide
 * is drawn apart at: in fenced code, or inside a block such as a written `<Grid>`, it is that block's text.
 */
export const splitRegions = (content: string): SlideRegions => {
  const tokens = slideTokens(content);
  const bodyFrom = tokens.find((token) => token.kind === 'frontmatter')?.to ?? 0;
  const bodyTo = tokens.find((token) => token.kind === 'notes')?.from ?? content.length;
  const lines = content.slice(bodyFrom, bodyTo).split('\n');
  // The renderer's own markers, by line: a split it does not draw would take a block apart when a region is written.
  const markers = new Map(
    regionMarkers(content)
      .filter(({ offset }) => offset >= bodyFrom && offset < bodyTo)
      .map(({ keys, offset }) => [content.slice(bodyFrom, offset).split('\n').length - 1, keys]),
  );

  const written: { keys: readonly string[]; lines: string[] }[] = [{ keys: [], lines: [] }];
  lines.forEach((line, index) => {
    const keys = markers.get(index);
    if (keys) {
      written.push({ keys, lines: [] });
    } else {
      written[written.length - 1].lines.push(line);
    }
  });

  const regions = written.reduce<SlideRegion[]>((regions, { keys, lines }) => {
    const text = trimBlankLines(lines.join('\n'));
    const index = regions.findIndex((region) => sameKeys(region.keys, keys));
    if (index < 0) {
      return [...regions, { keys, content: text }];
    }
    return regions.map((region, at) =>
      at === index ? { keys: region.keys, content: joinContent([region.content, text]) } : region,
    );
  }, []);

  return { frontmatter: content.slice(0, bodyFrom), regions, notes: content.slice(bodyTo).trim() };
};

/**
 * Writes a slide's parts back as markdown: what is said before any marker first, then each region under its marker. A
 * region of one cell with nothing in it is not written, since its marker would say nothing; a region of several
 * cells is, since its marker is what joins them.
 */
export const joinRegions = ({ frontmatter, regions, notes }: SlideRegions): string => {
  const leading = joinContent(regions.filter((region) => region.keys.length === 0).map((region) => region.content));
  const marked = regions
    .filter((region) => region.keys.length > 1 || (region.keys.length === 1 && region.content.length > 0))
    .map((region) => joinContent([regionMarker(region.keys), region.content]));
  const body = joinContent([leading, ...marked, notes]);
  const head = frontmatter.length === 0 || frontmatter.endsWith('\n') ? frontmatter : `${frontmatter}\n`;
  return body.length > 0 ? `${head}${head.length > 0 ? '\n' : ''}${body}\n` : head;
};

/**
 * The cells of a template a slide fills, in the order they are read: row by row, each from its start, a cell that
 * holds a grid giving its place to the cells of that grid.
 */
export const cellsInReadingOrder = (template: Grid): GridCell[] => templateRegions(template).map(({ cell }) => cell);

/** The cell a layout's first slot is, wherever it stands on the page. */
export const DEFAULT_REGION = 'default';

/**
 * The cell that takes what a slide says before any marker: the one named `default`, as a layout's first slot is, or
 * else the first in reading order. None on a page with no cells.
 */
export const leadingRegionKey = (template: Grid): string | undefined => {
  const keys = cellsInReadingOrder(template).map(gridCellKey);
  return keys.includes(DEFAULT_REGION) ? DEFAULT_REGION : keys[0];
};

const gridOf = (template: Grid, path: GridPath): Grid | undefined =>
  path.reduce<Grid | undefined>((grid, id) => grid?.cells.find((cell) => cell.id === id)?.grid, template);

/**
 * The box that cells named `keys` cover as one, and the grid it is a box of: the smallest that holds them all, so a
 * gutter between two of them is part of it. There is none where a key names no cell, where the cells stand in
 * different grids, or where the box would lie over a cell of that grid that is not named.
 */
export const mergedRegion = (
  template: Grid,
  keys: readonly string[],
  regions: readonly TemplateRegion[] = templateRegions(template),
): { path: GridPath; placement: Placement } | undefined => {
  const found = keys.map((key) => regions.find(({ cell }) => gridCellKey(cell) === key));
  const known = found.filter((region) => region !== undefined);
  if (known.length === 0 || known.length !== found.length) {
    return undefined;
  }
  const [{ path }] = known;
  const grid = gridOf(template, path);
  if (!grid || known.some((region) => !sameGridPath(region.path, path))) {
    return undefined;
  }
  const named = known.map(({ cell }) => cell);
  const col = Math.min(...named.map((cell) => cell.col));
  const row = Math.min(...named.map((cell) => cell.row));
  const placement = {
    col,
    row,
    colSpan: Math.max(...named.map((cell) => cell.col + cell.colSpan)) - col,
    rowSpan: Math.max(...named.map((cell) => cell.row + cell.rowSpan)) - row,
  };
  const others = grid.cells.filter((cell) => !named.includes(cell));
  return others.some((cell) => placementsOverlap(cell, placement)) ? undefined : { path, placement };
};

/** The tracks that cells named `keys` cover as one in the grid they share; see `mergedRegion`. */
export const mergedPlacement = (template: Grid, keys: readonly string[]): Placement | undefined =>
  mergedRegion(template, keys)?.placement;

/** One box of a slide's page: one cell of its template, or several drawn as one. */
export type RegionBox = {
  /** The cells the box covers, in reading order; the first is the cell whose properties the box takes. */
  keys: readonly string[];
  /** The grid the box is a box of: the cells that lead to it, none for the page's own. */
  path: GridPath;
  placement: Placement;
};

/** What a slide says in one box of its template. */
export type PlacedRegion = RegionBox & { content: string };

/** A region a slide wrote that its template could not place as written; the slide is still drawn. */
export type RegionIssue = { keys: readonly string[]; message: string };

/** What a slide wrote for some cells, whatever form the writing is held in. */
type Written<T> = { keys: readonly string[]; content: T };

type Laid<T> = {
  /** Every box of the page, with or without content, in reading order, and what was written for it, in order. */
  boxes: readonly (RegionBox & { parts: readonly T[] })[];
  /** What names no cell of the template: kept so writing the slide back loses nothing. */
  unplaced: readonly Written<T>[];
  issues: readonly RegionIssue[];
};

/**
 * Lays what a slide wrote on its template. What is written before the first marker goes to the cell named `default`,
 * as a layout's does to its first slot, or else to the first cell. A region of several cells joins them where they
 * stand in one grid and make a box that covers no other cell of it; where they do not, or a later region claims a
 * cell an earlier one joined, the content is drawn with the first cell it names and the problem is reported.
 */
export const layRegions = <T>(template: Grid, regions: readonly Written<T>[]): Laid<T> => {
  const leaves = templateRegions(template);
  const order = leaves.map(({ cell }) => gridCellKey(cell));
  const inOrder = (keys: readonly string[]) => order.filter((key) => keys.includes(key));
  const leading = leadingRegionKey(template);
  const issues: RegionIssue[] = [];
  const unplaced: Written<T>[] = [];

  // Joined boxes are settled first, so that a region of one cell knows whether its cell is still its own.
  const joined: { keys: string[]; path: GridPath; placement: Placement; parts: T[] }[] = [];
  const single = new Map<string, T[]>();
  const add = (key: string, content: T) => {
    const box = joined.find((box) => box.keys.includes(key));
    if (box) {
      box.parts.push(content);
    } else {
      single.set(key, [...(single.get(key) ?? []), content]);
    }
  };

  for (const region of regions.filter((region) => region.keys.length > 1)) {
    const merged = mergedRegion(template, region.keys, leaves);
    const claimed = joined.some((box) => box.keys.some((key) => region.keys.includes(key)));
    if (merged && !claimed) {
      // The box is only reserved here: what is written for it is added below, in the order the slide says it.
      joined.push({ keys: inOrder(region.keys), ...merged, parts: [] });
    }
  }

  for (const region of regions) {
    if (region.keys.length === 0) {
      if (leading !== undefined) {
        add(leading, region.content);
      } else {
        unplaced.push(region);
      }
      continue;
    }
    const known = inOrder(region.keys);
    if (known.length === 0) {
      issues.push({
        keys: region.keys,
        message: `No cell is named ${region.keys.map((key) => `"${key}"`).join(', ')}.`,
      });
      unplaced.push(region);
      continue;
    }
    if (region.keys.length === 1) {
      if (joined.some((box) => box.keys.includes(known[0]))) {
        issues.push({ keys: region.keys, message: `"${known[0]}" is part of a joined region.` });
      }
      add(known[0], region.content);
      continue;
    }
    const box = joined.find((box) => sameKeys(box.keys, known) && known.length === region.keys.length);
    if (box) {
      box.parts.push(region.content);
    } else {
      issues.push({ keys: region.keys, message: `${regionMarker(region.keys)} does not make one box of its own.` });
      add(known[0], region.content);
    }
  }

  const boxes = leaves.flatMap(({ cell, path }) => {
    const key = gridCellKey(cell);
    const box = joined.find((box) => box.keys.includes(key));
    if (box) {
      return box.keys[0] === key ? [box] : [];
    }
    const { col, row, colSpan, rowSpan } = cell;
    return [{ keys: [key], path, placement: { col, row, colSpan, rowSpan }, parts: single.get(key) ?? [] }];
  });

  return { boxes, unplaced, issues };
};

export type PlacedRegions = {
  /** Every box of the page, with or without content, in reading order. */
  placed: readonly PlacedRegion[];
  /** Regions that name no cell of the template: kept so writing the slide back loses nothing. */
  unplaced: readonly SlideRegion[];
  issues: readonly RegionIssue[];
};

/** A slide's regions, as markdown, laid on its template: one text to a box. */
export const placeRegions = (template: Grid, regions: readonly SlideRegion[]): PlacedRegions => {
  const { boxes, unplaced, issues } = layRegions(template, regions);
  return {
    placed: boxes.map(({ keys, path, placement, parts }) => ({ keys, path, placement, content: joinContent(parts) })),
    unplaced: unplaced.filter((region) => region.content.length > 0),
    issues,
  };
};

/**
 * The regions that write `placed` back: the leading cell's content with no marker where it stands alone, so a slide
 * of one region is plain markdown, and every other box under its marker.
 */
export const toRegions = (template: Grid, { placed, unplaced }: Omit<PlacedRegions, 'issues'>): SlideRegion[] => {
  const leading = leadingRegionKey(template);
  return [
    ...placed.map((region) =>
      region.keys.length === 1 && region.keys[0] === leading ? { ...region, keys: [] } : region,
    ),
    ...unplaced,
  ].map(({ keys, content }) => ({ keys, content }));
};

const boxOf = (placed: readonly PlacedRegion[], key: string) => placed.find((region) => region.keys.includes(key));

/** `placed` with the box that holds `key` saying `content`. */
export const setRegionContent = (
  placed: readonly PlacedRegion[],
  key: string,
  content: string,
): readonly PlacedRegion[] =>
  placed.map((region) => (region.keys.includes(key) && region.content !== content ? { ...region, content } : region));

/**
 * `placed` with the boxes that hold `keys` joined into one, saying what they said in reading order; unchanged where
 * they are already one box, where they stand in different grids, or where the box they would make covers a cell
 * that is not among them.
 */
export const joinPlacedRegions = (
  template: Grid,
  placed: readonly PlacedRegion[],
  keys: readonly string[],
): readonly PlacedRegion[] => {
  const boxes = placed.filter((region) => region.keys.some((key) => keys.includes(key)));
  const all = boxes.flatMap((region) => region.keys);
  const merged = mergedRegion(template, all);
  if (boxes.length < 2 || !merged) {
    return placed;
  }
  // A joined box stands on the gutters between its cells as well, which a check of cells alone does not see.
  const covered = placed.filter(
    (region) =>
      !boxes.includes(region) &&
      sameGridPath(region.path, merged.path) &&
      placementsOverlap(region.placement, merged.placement),
  );
  if (covered.length > 0) {
    return placed;
  }
  const box: PlacedRegion = { keys: all, ...merged, content: joinContent(boxes.map((region) => region.content)) };
  return placed.flatMap((region) => (region === boxes[0] ? [box] : boxes.includes(region) ? [] : [region]));
};

/**
 * `placed` with the joined box that holds `key` taken apart: each of its cells is its own box again, and the first
 * keeps what the box said.
 */
export const splitPlacedRegion = (
  template: Grid,
  placed: readonly PlacedRegion[],
  key: string,
): readonly PlacedRegion[] => {
  const box = boxOf(placed, key);
  if (!box || box.keys.length < 2) {
    return placed;
  }
  const cells = cellsInReadingOrder(template).filter((cell) => box.keys.includes(gridCellKey(cell)));
  const apart = cells.map(({ col, row, colSpan, rowSpan }, index): PlacedRegion => ({
    keys: [box.keys[index]],
    path: box.path,
    placement: { col, row, colSpan, rowSpan },
    content: index === 0 ? box.content : '',
  }));
  return placed.flatMap((region) => (region === box ? apart : [region]));
};
