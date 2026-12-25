//
// Copyright 2026 DXOS.org
//

import { Transcript } from '@dxos/types';

/** Longest time between the starts of two fragments of one sentence; after it, the speaker has begun again. */
const MAX_FRAGMENT_INTERVAL_MS = 15_000;

/** A sentence's last mark, with any quote or bracket that closes after it. */
const SENTENCE_END = /[.?!…。？！]["'”’」』)\]]*\s*$/u;

/**
 * What a transcript shows, with the fragments of one sentence joined into one line, since a call's transcription cuts at
 * short pauses. A line continues the one before it when the same speaker left that one without a sentence's end, moments
 * earlier. The joined line keeps the first fragment's id and start, so a view that already shows it updates it in place.
 */
export const toSentences = (
  contents: readonly Transcript.TranscriptEntry['content'][],
): (Transcript.Line | Transcript.Gap)[] => {
  const sentences: (Transcript.Line | Transcript.Gap)[] = [];
  // Read as written, not as corrected, so a later correction cannot split a line already shown.
  const unfinished = new Set(
    contents.flatMap((content) =>
      content._tag === 'utterance' && !SENTENCE_END.test(content.text) ? [content.id] : [],
    ),
  );
  let last: Transcript.Line | Transcript.Gap | undefined;
  for (const line of Transcript.toLines(contents)) {
    const sentence = sentences.at(-1);
    if (
      line._tag === 'utterance' &&
      last?._tag === 'utterance' &&
      sentence?._tag === 'utterance' &&
      line.speaker !== undefined &&
      line.speaker.id === last.speaker?.id &&
      line.start - last.start <= MAX_FRAGMENT_INTERVAL_MS &&
      unfinished.has(last.id)
    ) {
      const offset = sentence.text.length + 1;
      sentences[sentences.length - 1] = {
        ...sentence,
        text: `${sentence.text} ${line.text}`,
        end: line.end,
        entities: [
          ...sentence.entities,
          ...line.entities.map((entity) => ({ ...entity, start: entity.start + offset, end: entity.end + offset })),
        ],
      };
    } else {
      sentences.push(line);
    }
    last = line;
  }
  return sentences;
};
