//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { insertReferences } from '@dxos/assistant/Extraction';
import { type Ref } from '@dxos/echo';
import { type Transcript } from '@dxos/types';

import { type EntityLookup } from '../types/lookup.ts';
import { DEFAULT_STAGE_MODEL } from '../types/pipeline-config.ts';
import { type Stage } from '../types/stage.ts';

export type ExtractionInput = { window: readonly Transcript.Line[] };

const STOP_WORDS = new Set([
  'I',
  'Yes',
  'No',
  'But',
  'And',
  'Or',
  'So',
  'They',
  'We',
  'He',
  'She',
  'It',
  'The',
  'A',
  'An',
  'Is',
  'Are',
  'Was',
  'Were',
  'Be',
  'Been',
  'This',
  'That',
]);

/**
 * Deterministic proper-noun heuristic: capitalized word runs, minus sentence-initial stop-words.
 * The LLM seam (see `run`) replaces this with model-driven NER.
 */
export const extractProperNouns = (text: string): string[] => {
  const matches = text.match(/\b[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*\b/g) ?? [];
  return Array.from(new Set(matches.filter((word) => !STOP_WORDS.has(word))));
};

/** Marker that text already carries inline echo links, so extraction can skip it. */
export const isLinked = (text: string): boolean => text.includes('](echo:');

/** A proper noun of a text, and the object it names when one clearly fits. */
export type ResolvedNoun = {
  readonly quote: string;
  readonly match?: { readonly id: string; readonly ref: Ref.Ref<any> };
};

/** Resolves a text's proper nouns; one that fits several objects equally well is left unmatched. */
export const resolveEntities = async (text: string, lookup?: EntityLookup): Promise<readonly ResolvedNoun[]> =>
  Promise.all(
    extractProperNouns(text).map(async (quote): Promise<ResolvedNoun> => {
      // TODO(LLM seam): replace heuristic nouns with model NER, and disambiguate tied candidates against the
      // conversation window instead of leaving them unlinked. The lookup backend stays injected.
      const candidates = (await lookup?.(quote)) ?? []; // ranked best-first.
      // Auto-link only a clear winner: the top candidate must strictly out-rank the runner-up. Text search returns weak
      // spurious matches too, so counting candidates is not a reliable ambiguity signal; the rank gap is.
      const unambiguous =
        candidates.length === 1 || (candidates.length > 1 && candidates[0].score > candidates[1].score);
      return unambiguous ? { quote, match: candidates[0] } : { quote };
    }),
  );

/**
 * Rewrite text with inline `[noun](echo:/<id>)` links for entities matched by `lookup`, so markdown
 * consumers decorate them as dx-anchors. For text that becomes part of a document, which has no annotations.
 */
export const linkEntities = async (text: string, lookup: EntityLookup): Promise<string> => {
  if (isLinked(text)) {
    return text;
  }
  const references = (await resolveEntities(text, lookup)).flatMap(({ quote, match }) =>
    match ? [{ quote, id: match.id }] : [],
  );
  return references.length > 0 ? insertReferences(text, { references }) : text;
};

/** Annotates every place an utterance says a proper noun, with the object it names when one clearly fits. */
export const annotateUtterance = async (
  { id, text }: Pick<Transcript.Utterance, 'id' | 'text'>,
  lookup?: EntityLookup,
): Promise<readonly Transcript.EntityAnnotation[]> => {
  const nouns = await resolveEntities(text, lookup);
  const annotations: Transcript.EntityAnnotation[] = [];
  // Longest first, so "Anna Smith" is not also annotated as "Anna".
  for (const { quote, match } of nouns.toSorted((left, right) => right.quote.length - left.quote.length)) {
    for (const { index: start } of text.matchAll(new RegExp(`\\b${quote}\\b`, 'g'))) {
      const end = start + quote.length;
      if (annotations.every((other) => end <= other.start || start >= other.end)) {
        annotations.push({
          _tag: 'entity',
          utterance: id,
          start,
          end,
          quote,
          kind: 'proper-noun',
          ...(match && { reference: match.ref }),
        });
      }
    }
  }
  return annotations.toSorted((left, right) => left.start - right.start);
};

/**
 * Stage ②: annotate the proper nouns across the window, linked to the objects they name (via the injected
 * {@link EntityLookup}) where one clearly fits.
 *
 * Processes every utterance of the window with no annotated name (not just the newest). Under `latest-wins`
 * with a fast stream, runs for earlier utterances are dropped, so the surviving invocation must cover the
 * whole window — otherwise utterances behind the head never get annotated.
 */
export const makeExtractionStage = (): Stage<ExtractionInput> => ({
  id: 'extract',
  trigger: 'per-utterance',
  window: { blocks: 8 },
  concurrency: 'latest-wins',
  model: DEFAULT_STAGE_MODEL,
  run: ({ window }, ctx) =>
    Effect.forEach(
      window.filter(({ entities }) => entities.length === 0),
      (line) => Effect.promise(() => annotateUtterance(line, ctx.lookup)),
    ).pipe(Effect.map((annotations) => annotations.flat())),
});
