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

/** Places each issue at its text in the block, in order, so a phrase that occurs twice is matched once each. */
export const locateIssues = (text: string, issues: readonly GrammarIssue[]): Finding[] => {
  const findings: Finding[] = [];
  let from = 0;
  for (const issue of issues) {
    if (!issue.text || issue.text === issue.replacement) {
      continue;
    }
    let index = text.indexOf(issue.text, from);
    if (index < 0) {
      index = text.indexOf(issue.text);
    }
    if (index < 0 || findings.some((finding) => finding.from < index + issue.text.length && index < finding.to)) {
      continue;
    }

    findings.push({
      kind: 'grammar',
      from: index,
      to: index + issue.text.length,
      text: issue.text,
      message: issue.message,
      replacements: [issue.replacement],
    });
    from = index + issue.text.length;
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
            block.text,
            issues.filter((issue) => issue.key === block.key),
          ),
        ]),
      );
    }),
});
