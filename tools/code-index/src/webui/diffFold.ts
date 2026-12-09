//
// Copyright 2026 DXOS.org
//

/** Kept lines shown on each side of a change, as `git diff` shows them. */
export const CONTEXT = 3;

/** A fold hides at least this many lines; a shorter run costs as much to expand as to read. */
export const MIN_FOLD = 4;

/** A run of a diff as it is shown: lines, by their indices into the diff, or a fold standing for kept lines. */
export type DiffSegment =
  | { readonly kind: 'lines'; readonly indices: readonly number[] }
  | { readonly kind: 'fold'; readonly from: number; readonly to: number };

/**
 * A diff's lines with each long run of kept lines folded down to `context` lines either side of a
 * change. A run at the top or bottom keeps only the side next to the change; a diff with no change
 * at all is not folded, since then the kept lines are all there is to read.
 */
export const foldDiff = (
  ops: readonly string[],
  { context = CONTEXT, minFold = MIN_FOLD }: { readonly context?: number; readonly minFold?: number } = {},
): DiffSegment[] => {
  const changed = ops.flatMap((op, index) => (op === ' ' ? [] : [index]));
  if (changed.length === 0) {
    return ops.length === 0 ? [] : [{ kind: 'lines', indices: ops.map((_, index) => index) }];
  }
  const shown = new Set<number>();
  for (const index of changed) {
    for (let near = Math.max(0, index - context); near <= Math.min(ops.length - 1, index + context); near++) {
      shown.add(near);
    }
  }
  const segments: DiffSegment[] = [];
  let lines: number[] = [];
  for (let index = 0; index < ops.length;) {
    if (shown.has(index)) {
      lines.push(index++);
      continue;
    }
    let end = index;
    while (end < ops.length && !shown.has(end)) {
      end++;
    }
    if (end - index < minFold) {
      // Too short to fold: shown as it is.
      for (; index < end; index++) {
        lines.push(index);
      }
      continue;
    }
    if (lines.length > 0) {
      segments.push({ kind: 'lines', indices: lines });
      lines = [];
    }
    segments.push({ kind: 'fold', from: index, to: end });
    index = end;
  }
  if (lines.length > 0) {
    segments.push({ kind: 'lines', indices: lines });
  }
  return segments;
};
