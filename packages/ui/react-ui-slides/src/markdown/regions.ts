//
// Copyright 2026 DXOS.org
//

import {
  type Placement,
  type Template,
  type TemplateCell,
  placementsOverlap,
  templateCellKey,
} from '../template/index.ts';
import { fencedLines } from './split.ts';
import { slideTokens } from './tokens.ts';

const NAME = '[a-z0-9]+(?:-[a-z0-9]+)*';

/**
 * A line that starts a region of a slide on a template: `::name::` for one cell, `::left+right::` for the cells
 * between them drawn as one. Any cell name is taken, where a layout's slot markers take only the slots it knows.
 */
export const REGION_LINE = new RegExp(`^ {0,3}::(${NAME}(?:\\+${NAME})*)::\\s*$`);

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
 * Splits a slide's markdown at its region markers. The text before the first marker is the region with no keys, which
 * is always first; regions that name the same cells are read as one, in the order written. Fenced code is not split.
 */
export const splitRegions = (content: string): SlideRegions => {
  const tokens = slideTokens(content);
  const bodyFrom = tokens.find((token) => token.kind === 'frontmatter')?.to ?? 0;
  const bodyTo = tokens.find((token) => token.kind === 'notes')?.from ?? content.length;
  const lines = content.slice(bodyFrom, bodyTo).split('\n');
  const fenced = fencedLines(lines);

  const written: { keys: readonly string[]; lines: string[] }[] = [{ keys: [], lines: [] }];
  lines.forEach((line, index) => {
    const marker = fenced[index] ? null : REGION_LINE.exec(line);
    if (marker) {
      written.push({ keys: [...new Set(marker[1].split('+'))], lines: [] });
    } else {
      written[written.length - 1].lines.push(line);
    }
  });

  const regions = written.reduce<SlideRegion[]>((regions, { keys, lines }) => {
    // Blank lines around a region are the marker's, not the region's.
    const text = lines.join('\n').replace(/^(?:[ \t]*\n)+|\s+$/g, '');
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

/** The cells of a template in the order they are read: row by row, each from its start. */
export const cellsInReadingOrder = (template: Template): TemplateCell[] =>
  template.cells.toSorted((a, b) => a.row - b.row || a.col - b.col);

/**
 * The box that cells named `keys` cover as one: the smallest that holds them all, so a gutter between two of them is
 * part of it. There is none where a key names no cell, or where the box would lie over a cell that is not named.
 */
export const mergedPlacement = (template: Template, keys: readonly string[]): Placement | undefined => {
  const cells = keys.map((key) => template.cells.find((cell) => templateCellKey(cell) === key));
  const named = cells.filter((cell) => cell !== undefined);
  if (named.length === 0 || named.length !== cells.length) {
    return undefined;
  }
  const col = Math.min(...named.map((cell) => cell.col));
  const row = Math.min(...named.map((cell) => cell.row));
  const placement = {
    col,
    row,
    colSpan: Math.max(...named.map((cell) => cell.col + cell.colSpan)) - col,
    rowSpan: Math.max(...named.map((cell) => cell.row + cell.rowSpan)) - row,
  };
  const others = template.cells.filter((cell) => !named.includes(cell));
  return others.some((cell) => placementsOverlap(cell, placement)) ? undefined : placement;
};

/** What a slide says in one box of its template: one cell, or several drawn as one. */
export type PlacedRegion = {
  /** The cells the box covers, in reading order; the first is the cell whose properties the box takes. */
  keys: readonly string[];
  placement: Placement;
  content: string;
};

/** A region a slide wrote that its template could not place as written; the slide is still drawn. */
export type RegionIssue = { keys: readonly string[]; message: string };

export type PlacedRegions = {
  /** Every box of the page, with or without content, in reading order. */
  placed: readonly PlacedRegion[];
  /** Regions that name no cell of the template: kept so writing the slide back loses nothing. */
  unplaced: readonly SlideRegion[];
  issues: readonly RegionIssue[];
};

/**
 * Lays a slide's regions on its template. Text before the first marker goes to the first cell, as a layout's does to
 * its first slot. A region of several cells joins them where they make a box that covers no other cell; where they
 * do not, or a later region claims a cell an earlier one joined, the content is drawn with the first cell it names and
 * the problem is reported.
 */
export const placeRegions = (template: Template, regions: readonly SlideRegion[]): PlacedRegions => {
  const cells = cellsInReadingOrder(template);
  const order = cells.map(templateCellKey);
  const inOrder = (keys: readonly string[]) => order.filter((key) => keys.includes(key));
  const issues: RegionIssue[] = [];
  const unplaced: SlideRegion[] = [];

  // Joined boxes are settled first, so that a region of one cell knows whether its cell is still its own.
  const joined: { keys: string[]; placement: Placement; parts: string[] }[] = [];
  const single = new Map<string, string[]>();
  const add = (key: string, content: string) => {
    const box = joined.find((box) => box.keys.includes(key));
    if (box) {
      box.parts.push(content);
    } else {
      single.set(key, [...(single.get(key) ?? []), content]);
    }
  };

  for (const region of regions.filter((region) => region.keys.length > 1)) {
    const placement = mergedPlacement(template, region.keys);
    const claimed = joined.some((box) => box.keys.some((key) => region.keys.includes(key)));
    if (placement && !claimed) {
      joined.push({ keys: inOrder(region.keys), placement, parts: [region.content] });
    }
  }

  for (const region of regions) {
    if (region.keys.length === 0) {
      if (order.length > 0) {
        add(order[0], region.content);
      } else if (region.content.length > 0) {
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
    if (!box) {
      issues.push({ keys: region.keys, message: `${regionMarker(region.keys)} does not make one box of its own.` });
      add(known[0], region.content);
    }
  }

  const placed = cells.flatMap((cell): PlacedRegion[] => {
    const key = templateCellKey(cell);
    const box = joined.find((box) => box.keys.includes(key));
    if (box) {
      return box.keys[0] === key ? [{ keys: box.keys, placement: box.placement, content: joinContent(box.parts) }] : [];
    }
    const { col, row, colSpan, rowSpan } = cell;
    return [{ keys: [key], placement: { col, row, colSpan, rowSpan }, content: joinContent(single.get(key) ?? []) }];
  });

  return { placed, unplaced, issues };
};

/**
 * The regions that write `placed` back: the first cell's content with no marker where it stands alone, so a slide of
 * one region is plain markdown, and every other box under its marker.
 */
export const toRegions = (template: Template, { placed, unplaced }: Omit<PlacedRegions, 'issues'>): SlideRegion[] => {
  const first = cellsInReadingOrder(template).map(templateCellKey)[0];
  return [
    ...placed.map((region) =>
      region.keys.length === 1 && region.keys[0] === first ? { ...region, keys: [] } : region,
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
 * they are already one box, or where the box they would make covers a cell that is not among them.
 */
export const joinPlacedRegions = (
  template: Template,
  placed: readonly PlacedRegion[],
  keys: readonly string[],
): readonly PlacedRegion[] => {
  const boxes = placed.filter((region) => region.keys.some((key) => keys.includes(key)));
  const all = boxes.flatMap((region) => region.keys);
  const placement = mergedPlacement(template, all);
  if (boxes.length < 2 || !placement) {
    return placed;
  }
  // A joined box stands on the gutters between its cells as well, which a check of cells alone does not see.
  const covered = placed.filter((region) => !boxes.includes(region) && placementsOverlap(region.placement, placement));
  if (covered.length > 0) {
    return placed;
  }
  const box: PlacedRegion = { keys: all, placement, content: joinContent(boxes.map((region) => region.content)) };
  return placed.flatMap((region) => (region === boxes[0] ? [box] : boxes.includes(region) ? [] : [region]));
};

/**
 * `placed` with the joined box that holds `key` taken apart: each of its cells is its own box again, and the first
 * keeps what the box said.
 */
export const splitPlacedRegion = (
  template: Template,
  placed: readonly PlacedRegion[],
  key: string,
): readonly PlacedRegion[] => {
  const box = boxOf(placed, key);
  if (!box || box.keys.length < 2) {
    return placed;
  }
  const cells = cellsInReadingOrder(template).filter((cell) => box.keys.includes(templateCellKey(cell)));
  const apart = cells.map(({ col, row, colSpan, rowSpan }, index): PlacedRegion => ({
    keys: [box.keys[index]],
    placement: { col, row, colSpan, rowSpan },
    content: index === 0 ? box.content : '',
  }));
  return placed.flatMap((region) => (region === box ? apart : [region]));
};
