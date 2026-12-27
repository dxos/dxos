//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Block, type Finding, type LinkTarget, type Rule } from './types.ts';

/** The objects each name may refer to, longest name first. */
export type NameIndex = readonly { name: string; pattern: RegExp; targets: readonly LinkTarget[] }[];

/** Shorter names match too many ordinary words to be worth suggesting. */
const MIN_NAME_LENGTH = 3;

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Indexes objects by each of their names; a name shared by several objects is kept, so it can be skipped. */
export const createNameIndex = (entries: readonly { names: readonly string[]; target: LinkTarget }[]): NameIndex => {
  const byName = new Map<string, LinkTarget[]>();
  for (const { names, target } of entries) {
    for (const name of new Set(names.map((name) => name.trim()))) {
      if (name.length >= MIN_NAME_LENGTH) {
        const targets = byName.get(name) ?? [];
        if (!targets.some((existing) => existing.uri === target.uri)) {
          targets.push(target);
        }
        byName.set(name, targets);
      }
    }
  }

  return [...byName.entries()]
    .sort(([a], [b]) => b.length - a.length)
    .map(([name, targets]) => ({
      name,
      // Whole words only: a name inside a longer word is not a mention.
      pattern: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(name)}(?![\\p{L}\\p{M}\\p{N}])`, 'gu'),
      targets,
    }));
};

/** Finds the mentions of a block, longest name first, without overlaps. */
const findMentions = (text: string, index: NameIndex): Finding[] => {
  const claimed: { from: number; to: number }[] = [];
  const findings: Finding[] = [];
  for (const { pattern, targets } of index) {
    for (const match of text.matchAll(pattern)) {
      const from = match.index;
      const to = from + match[0].length;
      if (claimed.some((range) => range.from < to && from < range.to)) {
        continue;
      }

      // An ambiguous name still claims its range, so a shorter name inside it is not suggested either.
      claimed.push({ from, to });
      if (targets.length === 1) {
        findings.push({ kind: 'link', from, to, text: match[0], target: targets[0] });
      }
    }
  }

  return findings.sort((a, b) => a.from - b.from);
};

/** Suggests linking mentions of objects that exactly one object answers to. */
export const linkRule = (getIndex: () => NameIndex): Rule => ({
  id: 'link',
  check: (blocks: readonly Block[]) =>
    Effect.sync(() => {
      const index = getIndex();
      return new Map(blocks.map((block) => [block.key, index.length > 0 ? findMentions(block.text, index) : []]));
    }),
});
