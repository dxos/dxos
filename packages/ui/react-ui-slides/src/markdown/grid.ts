//
// Copyright 2026 DXOS.org
//

import { GRID_INDENT, LAYOUT_TAG, unindentGrids } from './grid-indent.ts';
import { MAX_TRACKS } from './remark-slidev.ts';
import { fencedLines } from './split.ts';

/** How one row or column of a grid is sized. */
export type GridTrack =
  /** A share of the space the other tracks leave; two tracks of `2` and `1` stand in a 2:1 ratio. */
  | { unit: 'fr'; value: number }
  /** An explicit size, in the pixels of the canvas the grid is drawn on. */
  | { unit: 'px'; value: number }
  /** The size of what the track holds. */
  | { unit: 'auto' };

export type GridAxis = 'cols' | 'rows';

export type GridCellTag = 'cell' | 'card';

/** One child of a grid. */
export type GridCell = {
  /** The tag the cell is written with; absent for content written straight inside the grid. */
  tag?: GridCellTag;
  /** Every attribute the tag carries, in written order, so one the editor has no control for is kept. */
  attributes: Record<string, string>;
  /** The cell's markdown, or the one grid it holds and nothing else. */
  content: string | Grid;
};

/** A `<Grid>`: the tracks it lays down and the cells that fill them in reading order. */
export type Grid = {
  /** One even track when the tag states none. */
  cols: GridTrack[];
  /** Empty when the tag states none: the cells then imply the rows, which share the height evenly. */
  rows: GridTrack[];
  /** The tag's other attributes (`align`, `variant`, any the editor does not know), in written order. */
  attributes: Record<string, string>;
  cells: GridCell[];
};

/** A grid and where in the text it was read from. */
export type GridBlock = { from: number; to: number; grid: Grid };

/** The indexes that lead from a grid down to one of its cells, through each grid nested on the way. */
export type GridPath = readonly number[];

export const isGrid = (content: string | Grid): content is Grid => typeof content !== 'string';

const FR: GridTrack = { unit: 'fr', value: 1 };

/** `count` tracks that share the space evenly. */
export const evenTracks = (count: number): GridTrack[] => Array.from({ length: count }, () => ({ ...FR }));

const COUNT = /^\d+$/;
const SIZED = /^(\d*\.?\d+)(fr|px)$/;

const parseTrack = (value: string): GridTrack | undefined => {
  if (value === 'auto') {
    return { unit: 'auto' };
  }
  const sized = SIZED.exec(value);
  if (!sized) {
    return undefined;
  }
  const size = Number(sized[1]);
  if (!(size > 0)) {
    return undefined;
  }
  return sized[2] === 'fr' ? { unit: 'fr', value: size } : { unit: 'px', value: size };
};

/**
 * The tracks a `cols` or `rows` attribute states: a count of even tracks (`3`), or a list sizing each
 * (`2fr 1fr auto 640px`). `undefined` when the value is neither, or states more tracks than a slide holds.
 */
export const parseTracks = (value: string): GridTrack[] | undefined => {
  const trimmed = value.trim();
  if (COUNT.test(trimmed)) {
    const count = Number(trimmed);
    return count >= 1 && count <= MAX_TRACKS ? evenTracks(count) : undefined;
  }
  const tracks = trimmed.split(/\s+/).map(parseTrack);
  if (tracks.length === 0 || tracks.length > MAX_TRACKS) {
    return undefined;
  }
  return tracks.every((track) => track !== undefined) ? tracks : undefined;
};

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/** The most decimal places a share is written with: enough to put a boundary on a line to the pixel. */
export const SHARE_PRECISION = 4;

export const formatTrack = (track: GridTrack): string => {
  switch (track.unit) {
    case 'auto':
      return 'auto';
    case 'fr':
      return `${round(track.value, SHARE_PRECISION)}fr`;
    case 'px':
      return `${round(track.value, 0)}px`;
  }
};

const isEven = (track: GridTrack): boolean => track.unit === 'fr' && track.value === 1;

/** Tracks as an attribute value: the count when they are all even, as a grid with no sizes is written. */
export const formatTracks = (tracks: readonly GridTrack[]): string =>
  tracks.every(isEven) ? String(tracks.length) : tracks.map(formatTrack).join(' ');

//
// Parse
//

const ATTRIBUTE = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

type TagName = 'grid' | GridCellTag;

/** A balanced pair of tags, with the offsets of the pair and of what it wraps. */
type Element = {
  name: TagName;
  attributes: Record<string, string>;
  from: number;
  to: number;
  innerFrom: number;
  innerTo: number;
  children: Element[];
};

const isTagName = (name: string): name is TagName => name === 'grid' || name === 'cell' || name === 'card';

const parseAttributes = (source: string): Record<string, string> => {
  const attributes: Record<string, string> = {};
  for (const match of source.matchAll(ATTRIBUTE)) {
    attributes[match[1]] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
};

/**
 * The layout tags of `content` as a tree. A closing tag with no opening one is left as the text it is, and so is an
 * opening tag that is never closed, whose children then belong to the element around it: half-typed markup changes
 * nothing but itself. Fenced code is skipped, since everything in it is literal.
 */
const parseElements = (content: string): Element[] => {
  const lines = content.split('\n');
  const fenced = fencedLines(lines);
  const roots: Element[] = [];
  const stack: Element[] = [];
  const attach = (element: Element) => (stack.at(-1)?.children ?? roots).push(element);

  let lineStart = 0;
  lines.forEach((line, index) => {
    const from = lineStart;
    lineStart += line.length + 1;
    if (fenced[index]) {
      return;
    }
    for (const match of line.matchAll(LAYOUT_TAG)) {
      const [raw, closing, rawName, attributes] = match;
      const name = rawName.toLowerCase();
      if (!isTagName(name) || attributes.trimEnd().endsWith('/')) {
        continue;
      }
      const tagFrom = from + match.index;
      const tagTo = tagFrom + raw.length;
      if (!closing) {
        stack.push({
          name,
          attributes: parseAttributes(attributes),
          from: tagFrom,
          to: tagTo,
          innerFrom: tagTo,
          innerTo: tagTo,
          children: [],
        });
        continue;
      }
      const opened = stack.findLastIndex((element) => element.name === name);
      if (opened < 0) {
        continue;
      }
      // Anything opened inside and never closed is text; what it held belongs to the element being closed.
      const unclosed = stack.splice(opened + 1);
      const element = stack.pop();
      if (!element) {
        continue;
      }
      element.children.push(...unclosed.flatMap((open) => open.children));
      element.children.sort((a, b) => a.from - b.from);
      element.innerTo = tagFrom;
      element.to = tagTo;
      attach(element);
    }
  });

  roots.push(...stack.flatMap((open) => open.children));
  return roots.sort((a, b) => a.from - b.from);
};

/** A cell's markdown without the blank line the serializer writes on each side of it, and otherwise exact. */
const unpad = (text: string): string => text.replace(/^\n{0,2}/, '').replace(/\n{0,2}$/, '');

const toGrid = (element: Element, source: string): Grid => {
  const { cols, rows, ...attributes } = element.attributes;
  const cells: GridCell[] = [];
  const loose = (from: number, to: number) => {
    const text = source.slice(from, to);
    if (text.trim().length > 0) {
      cells.push({ attributes: {}, content: unpad(text) });
    }
  };

  let cursor = element.innerFrom;
  for (const child of element.children) {
    loose(cursor, child.from);
    cells.push(
      child.name === 'grid'
        ? { attributes: {}, content: toGrid(child, source) }
        : { tag: child.name, attributes: child.attributes, content: cellContent(child, source) },
    );
    cursor = child.to;
  }
  loose(cursor, element.innerTo);

  return {
    cols: (cols !== undefined ? parseTracks(cols) : undefined) ?? evenTracks(1),
    rows: (rows !== undefined ? parseTracks(rows) : undefined) ?? [],
    attributes,
    cells,
  };
};

const cellContent = (element: Element, source: string): string | Grid => {
  const [child] = element.children;
  const only =
    element.children.length === 1 &&
    child.name === 'grid' &&
    source.slice(element.innerFrom, child.from).trim().length === 0 &&
    source.slice(child.to, element.innerTo).trim().length === 0;
  return only ? toGrid(child, source) : unpad(source.slice(element.innerFrom, element.innerTo));
};

/**
 * Every outermost `<Grid>` in `content`, in document order, with the range each was read from. A grid reads the same
 * indented or not (see `unindentGrids`).
 */
export const findGrids = (content: string): GridBlock[] => {
  const flat = unindentGrids(content);
  return parseElements(flat.text)
    .filter((element) => element.name === 'grid')
    .map((element) => ({
      from: flat.toSource(element.from),
      to: flat.toSource(element.to),
      grid: toGrid(element, flat.text),
    }));
};

//
// Serialize
//

const TAG_NAMES: Record<TagName, string> = { grid: 'Grid', cell: 'Cell', card: 'Card' };

const formatAttributes = (attributes: Record<string, string>): string =>
  Object.entries(attributes)
    .map(([name, value]) => (value.includes('"') ? ` ${name}='${value}'` : ` ${name}="${value}"`))
    .join('');

/** `text` one level in; a blank line stays blank, so no line ends in spaces. */
const indent = (text: string): string =>
  text
    .split('\n')
    .map((line) => (line.length > 0 ? ' '.repeat(GRID_INDENT) + line : line))
    .join('\n');

/** A cell as the markup that draws it: its tag around what it holds, or what it holds alone when it has no tag. */
export const serializeCell = (cell: GridCell): string => {
  const body = isGrid(cell.content) ? serializeGrid(cell.content) : cell.content;
  if (cell.tag === undefined) {
    return body;
  }
  const name = TAG_NAMES[cell.tag];
  const open = `<${name}${formatAttributes(cell.attributes)}>`;
  return body.length > 0 ? `${open}\n\n${indent(body)}\n\n</${name}>` : `${open}\n\n</${name}>`;
};

/**
 * A grid as the markup that draws it. Each tag stands on a line of its own with a blank line around what it wraps,
 * since the dialect reads a tag only as an HTML block of its own; what a tag wraps is indented by `GRID_INDENT`,
 * which the dialect takes out again before markdown reads it (see `unindentGrids`).
 */
export const serializeGrid = (grid: Grid): string => {
  const tracks: Record<string, string> = {
    ...(!(grid.cols.length === 1 && isEven(grid.cols[0])) && { cols: formatTracks(grid.cols) }),
    ...(grid.rows.length > 0 && { rows: formatTracks(grid.rows) }),
  };
  const cells = grid.cells.filter((cell) => cell.tag !== undefined || isGrid(cell.content) || cell.content.length > 0);
  return [
    `<Grid${formatAttributes({ ...tracks, ...grid.attributes })}>`,
    ...cells.map((cell) => indent(serializeCell(cell))),
    '</Grid>',
  ].join('\n\n');
};

/** `content` with the grid of `block` written over the range it was read from; the text around it is untouched. */
export const replaceGrid = (content: string, block: GridBlock, grid: Grid): string =>
  content.slice(0, block.from) + serializeGrid(grid) + content.slice(block.to);
