//
// Copyright 2026 DXOS.org
//

/** Characters of text one read shows, counted as a string's `length`; the rest is read with `offset`. */
export const MAX_TEXT_CHARS = 100_000;

/** The characters a read served out of a text of `total` characters. */
export type ServedRange = {
  readonly offset: number;
  readonly length: number;
  readonly total: number;
};

const HIGH_SURROGATE_START = 0xd800;
const HIGH_SURROGATE_END = 0xdbff;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(Math.floor(value), min), max);

/**
 * Cuts the window `{ offset, length }` out of `value`, in characters (UTF-16 code units). The window is clamped to the
 * text and to {@link MAX_TEXT_CHARS}, and a non-finite bound falls back to its default.
 */
export const sliceText = (
  value: string,
  { offset, length }: { offset?: number; length?: number } = {},
): { text: string; range: ServedRange } => {
  const total = value.length;
  const start = clamp(Number.isFinite(offset) ? (offset ?? 0) : 0, 0, total);
  const requested = clamp(Number.isFinite(length) ? (length ?? MAX_TEXT_CHARS) : MAX_TEXT_CHARS, 0, MAX_TEXT_CHARS);
  let end = Math.min(start + requested, total);
  // A window ending between the halves of a surrogate pair would hand back a broken character.
  if (end < total && end - start > 1) {
    const last = value.charCodeAt(end - 1);
    if (last >= HIGH_SURROGATE_START && last <= HIGH_SURROGATE_END) {
      end -= 1;
    }
  }
  return { text: value.slice(start, end), range: { offset: start, length: end - start, total } };
};

/**
 * The line that ends a partial read: which characters were served, of how many, and the call that reads on. Absent when
 * the whole text was served.
 */
export const continuation = (
  { offset, length, total }: ServedRange,
  { operation, entry }: { operation: string; entry?: string },
): string | undefined => {
  const end = offset + length;
  if (offset === 0 && end === total) {
    return undefined;
  }
  const served = `characters ${offset}-${end} of ${total}`;
  if (end >= total) {
    return `[${served}; this is the end of the text]`;
  }
  const input = `{ file${entry === undefined ? '' : `, entry: ${JSON.stringify(entry)}`}, offset: ${end} }`;
  return `[${served}; ${total - end} more. Read on with \`${operation}\` and ${input}]`;
};
