//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';

import { type ScriptedFact } from './script.ts';

//
// The fact extractor, scripted: the routine, pipeline-rdf's `indexFactsBatch` and the space's memory are real, and only
// the model is replaced, at the same AI service the scripted Kai stands behind. The answer is the JSON a real model
// returns for `LanguageModel.generateObject`, which the pipeline decodes against its own payload schema.
//

/** How pipeline-rdf's extraction instructions open, which tells its request from an agent session's. */
const EXTRACTION = 'You extract atomic propositions';

/** A message of the transcript the pipeline packs several documents into, under the tag a fact cites it by. */
const TRANSCRIPT_MESSAGE = /<message tag="(?<tag>[^"]+)"[^>]*>\n(?<text>[\s\S]*?)\n<\/message>/g;

/** The one document of a request that carries no transcript: its text follows the author and date. */
const DOCUMENT = /(?:^|\n)Message:\n(?<text>[\s\S]*)$/;

/** The pause before the answer, so a line is seen in the transcript before its facts land. */
const PACE = '1200 millis';

/** Whether a model request is the fact extraction's. */
export const isExtraction = (request: ScriptedLanguageModel.ScriptedRequest): boolean =>
  request.system.includes(EXTRACTION);

/** The documents of an extraction request: a transcript's tagged messages, else the single document, untagged. */
const documentsOf = (input: string): { tag?: string; text: string }[] => {
  const messages = Array.from(input.matchAll(TRANSCRIPT_MESSAGE)).map((match) => ({
    tag: match.groups?.tag,
    text: match.groups?.text ?? '',
  }));
  const text = input.match(DOCUMENT)?.groups?.text;
  return messages.length > 0 || text === undefined ? messages : [{ text }];
};

/**
 * Answers a fact extraction request with what `read` finds in each of its documents, every fact quoting its line and,
 * in a transcript, citing its message's tag. Not an extraction request: nothing, so the request goes on to the next
 * responder.
 */
export const makeExtractor =
  (read: (text: string) => readonly ScriptedFact[]) =>
  (request: ScriptedLanguageModel.ScriptedRequest): ScriptedLanguageModel.ScriptedTurn | undefined => {
    if (!isExtraction(request)) {
      return undefined;
    }
    const facts = documentsOf(request.text).flatMap(({ tag, text }) =>
      read(text.trim()).map((fact) => ({
        ...fact,
        polarity: fact.polarity ?? '+',
        factuality: fact.polarity === '-' ? 'CT-' : 'CT+',
        force: 'assertive',
        mood: 'declarative',
        quote: text.trim(),
        ...(tag && { message: tag }),
      })),
    );
    return { parts: [ScriptedLanguageModel.text(JSON.stringify({ facts }))], delay: PACE };
  };
