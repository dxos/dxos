//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Block, type Finding, type Rule } from './types.ts';

/** A grammar problem in a block, located by its exact text rather than by offset. */
export type GrammarIssue = {
  /** The block the issue is in. */
  key: string;
  /** The exact text of the block that is wrong. */
  text: string;
  /** What should replace it. */
  replacement: string;
  /** What is wrong, in a few words. */
  message: string;
};

/**
 * Finds grammar problems in blocks of prose. Engines report text rather than offsets, since a model cannot count
 * characters; `locateIssues` places them.
 *
 * Engines: `model` (a cheap LLM through `MarkdownOperation.CheckGrammar`). A local engine (Harper, Rust compiled to
 * WASM) fits the same interface: run it in the spelling worker and map each of its lints to a `GrammarIssue`.
 */
export interface GrammarChecker {
  check(blocks: readonly Pick<Block, 'key' | 'text'>[]): Effect.Effect<readonly GrammarIssue[]>;
}

const occurrences = (text: string, search: string): number[] => {
  const indexes: number[] = [];
  for (let index = text.indexOf(search); index >= 0; index = text.indexOf(search, index + 1)) {
    indexes.push(index);
  }
  return indexes;
};

/**
 * Places each issue at its text in the block. An issue whose text occurs more than once is dropped, since its fix could
 * land on the wrong occurrence; so is one that reaches into a masked span, since its fix would overwrite the code or
 * link the mask hides.
 */
export const locateIssues = (block: Pick<Block, 'text' | 'masks'>, issues: readonly GrammarIssue[]): Finding[] => {
  const findings: Finding[] = [];
  for (const issue of issues) {
    if (!issue.text || issue.text === issue.replacement) {
      continue;
    }
    const indexes = occurrences(block.text, issue.text);
    if (indexes.length !== 1) {
      continue;
    }
    const from = indexes[0];
    const to = from + issue.text.length;
    const overlaps = (range: { from: number; to: number }) => range.from < to && from < range.to;
    if (findings.some(overlaps) || block.masks?.some(overlaps)) {
      continue;
    }

    findings.push({
      kind: 'grammar',
      from,
      to,
      text: issue.text,
      message: issue.message,
      replacements: [issue.replacement],
    });
  }

  return findings.sort((a, b) => a.from - b.from);
};

/** Blocks with fewer words than this are headings or fragments, not sentences to check. */
const MIN_WORDS = 3;

/** Flags grammar problems; deferred, since an engine may take seconds. */
export const grammarRule = (checker: GrammarChecker): Rule => ({
  id: 'grammar',
  deferred: true,
  check: (blocks) =>
    Effect.gen(function* () {
      const prose = blocks.filter((block) => block.text.trim().split(/\s+/).length >= MIN_WORDS);
      const issues = prose.length > 0 ? yield* checker.check(prose) : [];
      return new Map(
        blocks.map((block) => [
          block.key,
          locateIssues(
            block,
            issues.filter((issue) => issue.key === block.key),
          ),
        ]),
      );
    }),
});
