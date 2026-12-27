//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { log } from '@dxos/log';

import { extractBlocks } from './blocks.ts';
import { type Block, type Finding, type FindingKind, type Rule } from './types.ts';

/** Blocks remembered per rule; a long document fits, and the least recently seen are dropped first. */
const CACHE_SIZE = 2_000;

/**
 * The findings a deferred rule answered, kept apart from the cache so an evicted block is not sent again; a document's
 * first blocks up to this many are the ones it checks, so every answer it needs fits and none is sent twice.
 */
const SETTLED_SIZE = 20_000;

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
export type ProofingControllerOptions = {
  /** Called when a deferred rule finishes, so the editor checks again and picks up its findings from the cache. */
  onDeferred?: () => void;
  /** Whether a rule runs, asked on every check, so a check can be switched without a new controller. */
  isEnabled?: (ruleId: FindingKind) => boolean;
};

export class ProofingController {
  readonly #rules: readonly {
    rule: Rule;
    cache: FindingCache;
    inflight: Set<string>;
    settled: Map<string, Finding[]>;
    /** The block keys the deferred rule judges in the document last checked. */
    current: { keys: Set<string> };
  }[];
  readonly #onDeferred?: () => void;
  readonly #isEnabled: (ruleId: FindingKind) => boolean;

  constructor(rules: readonly Rule[], { onDeferred, isEnabled = () => true }: ProofingControllerOptions = {}) {
    this.#rules = rules.map((rule) => ({
      rule,
      cache: new FindingCache(),
      inflight: new Set<string>(),
      settled: new Map<string, Finding[]>(),
      current: { keys: new Set<string>() },
    }));
    this.#onDeferred = onDeferred;
    this.#isEnabled = isEnabled;
  }

  /** Forgets cached findings, e.g. for the link rule when the space's people change. */
  invalidate(ruleId?: FindingKind): void {
    for (const { rule, cache, settled } of this.#rules) {
      if (!ruleId || rule.id === ruleId) {
        cache.clear();
        settled.clear();
      }
    }
  }

  /** The findings for the markdown, in its offsets, sorted by position. */
  check(markdown: string): Effect.Effect<Finding[]> {
    const rules = this.#rules;
    const isEnabled = this.#isEnabled;
    const onDeferred = this.#onDeferred;
    return Effect.gen(function* () {
      const blocks = extractBlocks(markdown);
      const results = new Map<FindingKind, Map<string, Finding[]>>();
      for (const { rule, cache, inflight, settled, current } of rules) {
        // Asked as each rule's turn comes, as one can be switched off while another is awaited.
        if (!isEnabled(rule.id)) {
          continue;
        }
        const resolved = new Map<string, Finding[]>();
        const pending = new Map<string, Block>();
        // A deferred rule judges only the document's first blocks, which its answers are kept for.
        const eligible = new Set<string>();
        for (const block of blocks) {
          if (rule.deferred && !eligible.has(block.key)) {
            if (eligible.size >= SETTLED_SIZE) {
              continue;
            }
            eligible.add(block.key);
          }
          // A deferred rule's answer outlives the reuse cache, so an evicted block still shows its findings.
          const cached = cache.get(block.key) ?? settled.get(block.key);
          if (cached) {
            resolved.set(block.key, cached);
          } else {
            pending.set(block.key, block);
          }
        }
        if (rule.deferred) {
          current.keys = eligible;
        }

        if (rule.deferred) {
          const blocks = [...pending.values()].filter((block) => !inflight.has(block.key));
          if (blocks.length > 0) {
            const generation = cache.generation;
            blocks.forEach((block) => inflight.add(block.key));
            yield* rule.check(blocks).pipe(
              Effect.tap((checked) =>
                Effect.sync(() => {
                  if (cache.generation === generation) {
                    blocks.forEach((block) => {
                      const findings = checked.get(block.key) ?? [];
                      cache.set(block.key, findings);
                      settled.set(block.key, findings);
                    });
                    // The oldest answers go first, never one the document last checked still needs.
                    for (const key of settled.keys()) {
                      if (settled.size <= SETTLED_SIZE) {
                        break;
                      }
                      if (!current.keys.has(key)) {
                        settled.delete(key);
                      }
                    }
                  }
                  onDeferred?.();
                }),
              ),
              Effect.catchCause((cause) =>
                Effect.sync(() => log.warn('proofing rule failed', { rule: rule.id, cause })),
              ),
              Effect.ensuring(Effect.sync(() => blocks.forEach((block) => inflight.delete(block.key)))),
              Effect.forkDetach,
            );
          }
        } else if (pending.size > 0) {
          const generation = cache.generation;
          const checked = yield* rule.check([...pending.values()]);
          for (const key of pending.keys()) {
            // A block the rule could not judge shows no findings and is not cached, so it is checked again.
            const findings = checked.get(key);
            if (findings && cache.generation === generation) {
              cache.set(key, findings);
            }
            resolved.set(key, findings ?? []);
          }
        }

        results.set(rule.id, resolved);
      }

      const links: Finding[] = [];
      const others: Finding[] = [];
      for (const block of blocks) {
        for (const [kind, resolved] of results) {
          for (const finding of resolved.get(block.key) ?? []) {
            (kind === 'link' ? links : others).push({
              ...finding,
              from: block.from + finding.from,
              to: block.from + finding.to,
            });
          }
        }
      }

      // A name that matches an object is a mention to link, not a misspelling; a grammar problem stays.
      return [
        ...links,
        ...others.filter((finding) => finding.kind !== 'spelling' || !links.some((link) => overlaps(link, finding))),
      ].sort((a, b) => a.from - b.from);
    });
  }
}
