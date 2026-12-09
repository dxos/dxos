//
// Copyright 2026 DXOS.org
//

import { type DiffLine, lineDiff } from './lineDiff.ts';

/** A token of source: its text and where it sits in its line. */
type Token = { readonly text: string; readonly line: number; readonly from: number; readonly to: number };

/**
 * The tokens of JavaScript-like source, whitespace left out: strings and comments whole, then names
 * and numbers, the multi-character operators, and any other character on its own. It reads TypeScript
 * as the parser would split it, close enough to align two versions of a declaration token by token.
 */
const TOKEN =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|[A-Za-z_$][\w$]*|\d[\w.]*|=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\.\.\.|\S/g;

const tokenize = (text: string): Token[] => {
  const starts = [0];
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '\n') {
      starts.push(index + 1);
    }
  }
  const tokens: Token[] = [];
  let line = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index;
    while (line + 1 < starts.length && starts[line + 1] <= start) {
      line++;
    }
    // A token spanning lines (a block comment, a template) is marked on the line it starts on, to that line's end.
    const lineEnd = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
    tokens.push({
      text: match[0],
      line,
      from: start - starts[line],
      to: Math.min(start + match[0].length, lineEnd) - starts[line],
    });
  }
  return tokens;
};

/** Whether two texts are the same code laid out differently: the same tokens, whatever the whitespace between them. */
const sameTokens = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((token, index) => token === right[index]);

/** Past this many cells the token table costs more than the emphasis is worth; lines are still marked whole. */
const MAX_CELLS = 4_000_000;

/** Which tokens of each side have no counterpart in the other, by longest common subsequence of their texts. */
const unmatched = (left: readonly Token[], right: readonly Token[]) => {
  const width = right.length + 1;
  const common = new Uint32Array((left.length + 1) * width);
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      common[i * width + j] =
        left[i].text === right[j].text
          ? common[(i + 1) * width + j + 1] + 1
          : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }
  const removed: Token[] = [];
  const added: Token[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i].text === right[j].text) {
      i++;
      j++;
    } else if (j >= right.length || (i < left.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      removed.push(left[i++]);
    } else {
      added.push(right[j++]);
    }
  }
  return { removed, added };
};

/** A line of a token-aware diff: which side's line it shows, and the columns of its changed tokens. */
export type SemanticLine = DiffLine & {
  readonly side: 'before' | 'after';
  readonly index: number;
  /** `[from, to)` columns of the tokens that changed, when only some of the line's did; empty otherwise. */
  readonly marks: readonly (readonly [number, number])[];
};

/**
 * `after` against `before` as a reviewer reads a change: a run of lines that differs only in layout
 * (re-wrapping, indentation, blank lines) is no change and shows as the head's lines kept; in a
 * changed line, the tokens that changed are marked, so `a + b` → `b + a` points at the swap rather than
 * the whole line. Lines are laid out by `lineDiff`; tokens are aligned across the whole text.
 */
export const semanticDiff = (before: string, after: string): SemanticLine[] => {
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  const leftTokens = tokenize(before);
  const rightTokens = tokenize(after);
  const tokensOf = (tokens: readonly Token[], lines: ReadonlySet<number>) =>
    tokens.filter((token) => lines.has(token.line)).map((token) => token.text);

  // Lay out by lines, then turn each changed run that only re-lays its tokens into the head's lines, kept.
  const lines: SemanticLine[] = [];
  let beforeLine = 0;
  let afterLine = 0;
  const diff = lineDiff(before, after);
  for (let start = 0; start < diff.length;) {
    if (diff[start].op === ' ') {
      lines.push({ ...diff[start], side: 'after', index: afterLine++, marks: [] });
      beforeLine++;
      start++;
      continue;
    }
    let end = start;
    while (end < diff.length && diff[end].op !== ' ') {
      end++;
    }
    const run = diff.slice(start, end);
    const removedLines = run.filter((line) => line.op === '-').map((_, offset) => beforeLine + offset);
    const addedLines = run.filter((line) => line.op === '+').map((_, offset) => afterLine + offset);
    if (sameTokens(tokensOf(leftTokens, new Set(removedLines)), tokensOf(rightTokens, new Set(addedLines)))) {
      lines.push(
        ...addedLines.map((index): SemanticLine => ({
          op: ' ',
          text: afterLines[index],
          side: 'after',
          index,
          marks: [],
        })),
      );
    } else {
      lines.push(
        ...removedLines.map((index): SemanticLine => ({
          op: '-',
          text: beforeLines[index],
          side: 'before',
          index,
          marks: [],
        })),
        ...addedLines.map((index): SemanticLine => ({
          op: '+',
          text: afterLines[index],
          side: 'after',
          index,
          marks: [],
        })),
      );
    }
    beforeLine += removedLines.length;
    afterLine += addedLines.length;
    start = end;
  }

  if (leftTokens.length * rightTokens.length > MAX_CELLS) {
    return lines;
  }
  const { removed, added } = unmatched(leftTokens, rightTokens);
  const marksOf = (changed: readonly Token[], all: readonly Token[], text: readonly string[]) => {
    const byLine = new Map<number, [number, number][]>();
    for (const token of changed) {
      const marks = byLine.get(token.line) ?? [];
      const last = marks.at(-1);
      // Changed tokens with only whitespace between them are one mark, so the emphasis reads as a run, not a stutter.
      if (last && /^\s*$/.test(text[token.line].slice(last[1], token.from))) {
        last[1] = token.to;
      } else {
        marks.push([token.from, token.to]);
      }
      byLine.set(token.line, marks);
    }
    // A line whose every token changed is marked by its background alone; emphasis is for a part of one.
    const counts = new Map<number, number>();
    for (const token of all) {
      counts.set(token.line, (counts.get(token.line) ?? 0) + 1);
    }
    const changedCounts = new Map<number, number>();
    for (const token of changed) {
      changedCounts.set(token.line, (changedCounts.get(token.line) ?? 0) + 1);
    }
    return new Map([...byLine].filter(([line]) => (changedCounts.get(line) ?? 0) < (counts.get(line) ?? 0)));
  };
  const marks = {
    before: marksOf(removed, leftTokens, beforeLines),
    after: marksOf(added, rightTokens, afterLines),
  };
  return lines.map((line) => (line.op === ' ' ? line : { ...line, marks: marks[line.side].get(line.index) ?? [] }));
};
