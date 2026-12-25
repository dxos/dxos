//
// Copyright 2026 DXOS.org
//

import { type Transcript } from '@dxos/types';

/**
 * Splits text into complete sentences plus a trailing incomplete remainder.
 *
 * A run of `.`/`!`/`?` followed by whitespace or end-of-string terminates a sentence; an ellipsis
 * (`..`+) is treated as non-terminal so mid-thought pauses keep accumulating. Abbreviations are not
 * special-cased — this is a deterministic heuristic, not a full sentence tokenizer.
 */
export const splitSentences = (text: string): { sentences: string[]; rest: string } => {
  const sentences: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char !== '.' && char !== '!' && char !== '?') {
      continue;
    }
    // Collapse a run of terminators (e.g. "?!" or "...").
    let end = index;
    while (end + 1 < text.length && (text[end + 1] === '.' || text[end + 1] === '!' || text[end + 1] === '?')) {
      end++;
    }
    const isEllipsis = text.slice(index, end + 1).startsWith('..');
    const next = text[end + 1];
    const atBoundary = next === undefined || /\s/.test(next);
    if (!isEllipsis && atBoundary) {
      const sentence = text.slice(start, end + 1).trim();
      if (sentence.length > 0) {
        sentences.push(sentence);
      }
      start = end + 1;
    }
    index = end;
  }
  return { sentences, rest: text.slice(start).trim() };
};

/**
 * Accumulates ASR fragments (which cut mid-sentence at chunk boundaries) and re-emits complete,
 * sentence-aligned utterances. Each one takes the start of the fragment that began the sentence and the end of the
 * fragment that finished it. `flush` emits whatever remains (e.g. on stop).
 */
export class SentenceBuffer {
  #text = '';
  /** The fragment that began the pending sentence. */
  #first?: Transcript.Utterance;
  /** The last fragment heard. */
  #last?: Transcript.Utterance;
  /** Sentences emitted, which keeps their ids apart: one fragment may begin several. */
  #count = 0;

  /** Text held back until its sentence is complete. */
  get pending(): string {
    return this.#text;
  }

  /** Append a fragment; returns any complete sentences it produced. */
  push(fragment: Transcript.Utterance): Transcript.Utterance[] {
    const heard = fragment.text.trim();
    if (heard.length === 0) {
      return [];
    }
    const first = this.#text.length > 0 ? (this.#first ?? fragment) : fragment;
    const { sentences, rest } = splitSentences(this.#text.length > 0 ? `${this.#text} ${heard}` : heard);
    this.#text = rest;
    this.#last = fragment;
    // A sentence left over after others began in this fragment, since the earlier ones ended here.
    this.#first = sentences.length > 0 ? fragment : first;
    return sentences.map((text, index) => this.#make(text, index === 0 ? first : fragment, fragment));
  }

  /** Emit any buffered text as a final sentence. */
  flush(): Transcript.Utterance[] {
    const text = this.#text;
    const first = this.#first;
    const last = this.#last;
    this.#text = '';
    this.#first = undefined;
    return first && last && text.length > 0 ? [this.#make(text, first, last)] : [];
  }

  #make(text: string, first: Transcript.Utterance, { end }: Transcript.Utterance): Transcript.Utterance {
    return {
      _tag: 'utterance',
      id: `${first.id}-${this.#count++}`,
      final: true,
      text,
      start: first.start,
      ...(end !== undefined && { end }),
      ...(first.speaker && { speaker: first.speaker }),
    };
  }
}
