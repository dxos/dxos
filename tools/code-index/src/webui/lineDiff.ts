//
// Copyright 2026 DXOS.org
//

/** One line of a diff: kept, removed from the old text, or added in the new one. */
export type DiffLine = { readonly op: ' ' | '-' | '+'; readonly text: string };

/** Past this many cells the table costs more than the card is worth; the diff falls back to all-removed, all-added. */
const MAX_CELLS = 4_000_000;

/**
 * The lines of `after` against `before`, by longest common subsequence: removals before additions
 * within each changed run, as a unified diff lists them. Quadratic, which a card's excerpt affords.
 */
export const lineDiff = (before: string, after: string): DiffLine[] => {
  const left = before === '' ? [] : before.split('\n');
  const right = after === '' ? [] : after.split('\n');
  if (left.length * right.length > MAX_CELLS) {
    return [
      ...left.map((text): DiffLine => ({ op: '-', text })),
      ...right.map((text): DiffLine => ({ op: '+', text })),
    ];
  }
  // `common[i][j]`: the longest common subsequence of `left[i..]` and `right[j..]`, one flat row per `i`.
  const width = right.length + 1;
  const common = new Uint32Array((left.length + 1) * width);
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      common[i * width + j] =
        left[i] === right[j]
          ? common[(i + 1) * width + j + 1] + 1
          : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      lines.push({ op: ' ', text: left[i++] });
      j++;
    } else if (j >= right.length || (i < left.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      lines.push({ op: '-', text: left[i++] });
    } else {
      lines.push({ op: '+', text: right[j++] });
    }
  }
  return lines;
};
