//
// Copyright 2026 DXOS.org
//

import { fenceTracker } from './split.ts';

/** Spaces a grid's markup is indented by for each layout tag around a line. */
export const GRID_INDENT = 2;

/** A layout tag anywhere in a line: whether it closes, its name, and its attributes. */
export const LAYOUT_TAG = /<(\/?)(grid|cell|card)(?![\w-])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;

const TAG_LINE = /^\s*<\/?(?:grid|cell|card)(?![\w-])(?:[^>"']|"[^"]*"|'[^']*')*>\s*$/i;

const leading = (line: string): number => line.length - line.trimStart().length;

/** Opens and closes the layout tags of a line on `stack`; a closing tag nothing opened changes nothing. */
const applyTags = (stack: string[], line: string) => {
  for (const [, closing, rawName, attributes] of line.matchAll(LAYOUT_TAG)) {
    if (attributes.trimEnd().endsWith('/')) {
      continue;
    }
    const name = rawName.toLowerCase();
    if (!closing) {
      stack.push(name);
      continue;
    }
    const opened = stack.lastIndexOf(name);
    if (opened >= 0) {
      stack.length = opened;
    }
  }
};

/**
 * `markdown` with the indentation of every `<Grid>` taken out, so markdown reads what the grid holds: indented four
 * spaces, a cell's text would be code and its tags text. Inside a grid a tag on a line of its own loses all its
 * indentation; the lines between two such tags lose what they share, up to the depth they are nested at, so text
 * written without indentation keeps the indentation that is its own (a nested list, say).
 */
export const unindentGrids = (markdown: string): { text: string; toSource: (offset: number) => number } => {
  const lines = markdown.split('\n');
  const strip = lines.map(() => 0);
  const stack: string[] = [];
  const fenced = fenceTracker();

  let run: number[] = [];
  let runDepth = 0;
  const endRun = () => {
    const shared = run.filter((index) => lines[index].trim().length > 0).map((index) => leading(lines[index]));
    const amount = Math.min(runDepth * GRID_INDENT, ...shared);
    for (const index of run) {
      strip[index] = Math.min(amount, leading(lines[index]));
    }
    run = [];
  };

  lines.forEach((line, index) => {
    const depth = stack.length;
    if (depth === 0) {
      if (!fenced(line)) {
        applyTags(stack, line);
      }
      return;
    }
    // A fence indented with its cell is still a fence.
    const literal = fenced(line.slice(Math.min(leading(line), depth * GRID_INDENT)));
    if (!literal && TAG_LINE.test(line)) {
      endRun();
      strip[index] = leading(line);
      applyTags(stack, line);
      return;
    }
    if (run.length === 0) {
      runDepth = depth;
    }
    run.push(index);
    if (!literal) {
      applyTags(stack, line);
    }
  });
  endRun();

  if (strip.every((count) => count === 0)) {
    return { text: markdown, toSource: (offset) => offset };
  }

  // For each shortened line, where it starts in `text` and how much it lost.
  const removed: { at: number; count: number }[] = [];
  const output: string[] = [];
  let offset = 0;
  lines.forEach((line, index) => {
    if (strip[index] > 0) {
      removed.push({ at: offset, count: strip[index] });
    }
    const kept = line.slice(strip[index]);
    output.push(kept);
    offset += kept.length + 1;
  });
  return {
    text: output.join('\n'),
    toSource: (position) =>
      removed.reduce((source, { at, count }) => (at <= position ? source + count : source), position),
  };
};
