//
// Copyright 2026 DXOS.org
//

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type MentionPatternOptions = {
  /** Match the listed names only, rather than any `@word`. */
  strict?: boolean;
};

/** Listed names first, longest first, so `@Jane Doe` wins over `@Jane`; case-insensitive, as completion is. */
export const mentionPattern = (names: readonly string[] = [], { strict }: MentionPatternOptions = {}): RegExp => {
  const listed = names
    .filter((name) => name.length > 0)
    .toSorted((left, right) => right.length - left.length)
    .map(escapeRegExp)
    .join('|');
  const alternatives = [
    ...(listed ? [`(?:${listed})(?![\\p{L}\\p{N}_])`] : []),
    // `(?!)` never matches: with nothing listed, a strict pattern has nothing to find.
    ...(strict ? (listed ? [] : ['(?!)']) : ['[\\p{L}\\p{N}_]+']),
  ];
  return new RegExp(`(?<![\\p{L}\\p{N}_.@])@(${alternatives.join('|')})`, 'giu');
};

/** The `names` that `text` mentions as `@name`, each once, spelled as listed. */
export const findMentions = (text: string, names: readonly string[]): string[] => {
  const mentioned = new Set(
    [...text.matchAll(mentionPattern(names, { strict: true }))].map((match) => match[1].toLowerCase()),
  );
  return [...new Set(names)].filter((name) => mentioned.has(name.toLowerCase()));
};
