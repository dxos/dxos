//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { extractBlocks } from './blocks.ts';
import { type Block, type Finding, type FindingKind, type Rule } from './types.ts';

/** Blocks remembered per rule; a long document fits, and the least recently seen are dropped first. */
const CACHE_SIZE = 2_000;

/** A least-recently-used cache of a rule's findings by block key. */
class FindingCache {
  readonly #entries = new Map<string, Finding[]>();
  /** Bumped on `clear`, so a check that started before it cannot store what it found with the old inputs. */
  generation = 0;

  get(key: string): Finding[] | undefined {
    const findings = this.#entries.get(key);
    if (findings) {
      this.#entries.delete(key);
      this.#entries.set(key, findings);
    }
    return findings;
  }

  set(key: string, findings: Finding[]): void {
    this.#entries.delete(key);
    this.#entries.set(key, findings);
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= CACHE_SIZE) {
        break;
      }
      this.#entries.delete(oldest);
    }
  }

  clear(): void {
    this.#entries.clear();
    this.generation++;
  }
}

const overlaps = (a: Finding, b: Finding): boolean => a.from < b.to && b.from < a.to;

/**
 * Runs proofing rules over a document's markdown. Each rule's findings are cached per block, so a check after an edit
 * runs the rules only on the blocks the edit changed.
 */
export class ProofingController {
  readonly #rules: readonly { rule: Rule; cache: FindingCache }[];

  constructor(rules: readonly Rule[]) {
    this.#rules = rules.map((rule) => ({ rule, cache: new FindingCache() }));
  }

  /** Forgets cached findings, e.g. for the link rule when the space's people change. */
  invalidate(ruleId?: FindingKind): void {
    for (const { rule, cache } of this.#rules) {
      if (!ruleId || rule.id === ruleId) {
        cache.clear();
      }
    }
  }

  /** The findings for the markdown, in its offsets, sorted by position. */
  check(markdown: string): Effect.Effect<Finding[]> {
    const rules = this.#rules;
    return Effect.gen(function* () {
      const blocks = extractBlocks(markdown);
      const results = new Map<FindingKind, Map<string, Finding[]>>();
      for (const { rule, cache } of rules) {
        const resolved = new Map<string, Finding[]>();
        const pending = new Map<string, Block>();
        for (const block of blocks) {
          const cached = cache.get(block.key);
          if (cached) {
            resolved.set(block.key, cached);
          } else {
            pending.set(block.key, block);
          }
        }

        if (pending.size > 0) {
          const generation = cache.generation;
          const checked = yield* rule.check([...pending.values()]);
          for (const key of pending.keys()) {
            const findings = checked.get(key) ?? [];
            if (cache.generation === generation) {
              cache.set(key, findings);
            }
            resolved.set(key, findings);
          }
        }

        results.set(rule.id, resolved);
      }

      const links: Finding[] = [];
      const spelling: Finding[] = [];
      for (const block of blocks) {
        for (const [kind, resolved] of results) {
          for (const finding of resolved.get(block.key) ?? []) {
            (kind === 'link' ? links : spelling).push({
              ...finding,
              from: block.from + finding.from,
              to: block.from + finding.to,
            });
          }
        }
      }

      // A name that matches an object is a mention to link, not a misspelling.
      return [...links, ...spelling.filter((finding) => !links.some((link) => overlaps(link, finding)))].sort(
        (a, b) => a.from - b.from,
      );
    });
  }
}
