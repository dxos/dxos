//
// Copyright 2026 DXOS.org
//

import { type Support, Terms } from '@dxos/pipeline-support';

import { type Citation, type CitationScope, type Reason } from './model.ts';

/** The share of a question's terms its evidence must hold, together, for the agent to answer. */
export const ANSWER_THRESHOLD = 0.6;

/** The share one passage must hold to count towards an answer. */
const PASSAGE_THRESHOLD = 0.25;

/** The share one passage must hold to be shown to the operator as the closest thing found. */
const HINT_THRESHOLD = 0.15;

/** Passages cited of one kind: two only when they hold the question equally well. */
const MAX_CITATIONS = 2;

export type Library = Record<CitationScope, readonly Support.Passage[]>;

const ABOUT_CLIENT = /\b(our|we|us|my)\b/i;
const ABOUT_RULES = /\b(rules?|must|required?|allowed)\b/i;

/** The kinds of knowledge a question needs: "our" asks about the client, "rule" or "must" about every firm. */
export const needsOf = (question: string): CitationScope[] => {
  const needs: CitationScope[] = [];
  if (ABOUT_CLIENT.test(question)) {
    needs.push('client');
  }
  if (ABOUT_RULES.test(question)) {
    needs.push('general');
  }
  return needs.length > 0 ? needs : ['client', 'general'];
};

type Scored = { readonly citation: Citation; readonly shared: ReadonlySet<string>; readonly coverage: number };

const score = (wanted: ReadonlySet<string>, scope: CitationScope, passages: readonly Support.Passage[]): Scored[] =>
  passages
    .map(({ document, title, heading, text }) => {
      const found = Terms.terms(`${title} ${heading} ${text}`);
      const shared = new Set([...wanted].filter((term) => found.has(term)));
      return {
        citation: { scope, title, heading, quote: text, source: document },
        shared,
        coverage: wanted.size === 0 ? 0 : shared.size / wanted.size,
      };
    })
    // Ties keep library order, so the same evidence always gives the same citations.
    .sort((first, second) => second.coverage - first.coverage);

const best = (scored: readonly Scored[], threshold: number): Scored[] =>
  scored.filter(({ coverage }) => coverage >= threshold && coverage === scored[0].coverage).slice(0, MAX_CITATIONS);

/** The share of the wanted terms that the passages hold together. */
const coverageOf = (wanted: ReadonlySet<string>, scored: readonly Scored[]): number =>
  wanted.size === 0 ? 0 : new Set(scored.flatMap(({ shared }) => [...shared])).size / wanted.size;

export type Finding = {
  readonly citations: readonly Citation[];
  /** The share of the question's terms the citations hold together, 0..1. */
  readonly confidence: number;
  /** Why the citations do not answer the question; absent when they do. */
  readonly reason?: Extract<Reason, 'no-evidence' | 'low-confidence'>;
};

/** Searches each kind of knowledge a question needs; an answer needs a passage of every kind. */
export const search = (
  question: string,
  library: Library,
  needs: readonly CitationScope[] = needsOf(question),
): Finding => {
  const wanted = Terms.terms(question);
  const found = needs.map((scope) => score(wanted, scope, library[scope]));
  const strong = found.map((scored) => best(scored, PASSAGE_THRESHOLD));
  const confidence = coverageOf(wanted, strong.flat());
  // A question that names neither kind may be answered from one of them.
  const complete =
    strong.every((scored) => scored.length > 0) || (!ABOUT_CLIENT.test(question) && !ABOUT_RULES.test(question));
  if (complete && confidence >= ANSWER_THRESHOLD) {
    return { citations: strong.flat().map(({ citation }) => citation), confidence };
  }
  const hints = found.flatMap((scored) => best(scored, HINT_THRESHOLD));
  return {
    citations: hints.map(({ citation }) => citation),
    confidence: coverageOf(wanted, hints),
    reason: hints.length === 0 ? 'no-evidence' : 'low-confidence',
  };
};
