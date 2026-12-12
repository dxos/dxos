//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import model from 'wink-eng-lite-web-model';
import winkNLP from 'wink-nlp';

import { assembleDocument } from './align.ts';
import { type Document, type RawSentence, Upos } from './Document.ts';
import { type Parser } from './parse.ts';

type Wink = ReturnType<typeof winkNLP>;

// Loading the model takes about 50 ms, as long as parsing a thousand lines, so it is loaded once, on first use.
let wink: Wink | undefined;

const isUpos = Schema.is(Upos);

const load = (): Wink => (wink ??= winkNLP(model));

/**
 * Tags `text` with UPOS on the device: wink-nlp's English model, with no model request, about 0.05 ms a line.
 * Less accurate than {@link parseText}, so suited to every line of a transcript rather than to a single careful read.
 */
export const parseTextLocal = (text: string): Document => {
  const nlp = load();
  const document = nlp.readDoc(text).sentences();
  const sentences: RawSentence[] = [];
  for (let sentenceIndex = 0; sentenceIndex < document.length(); sentenceIndex++) {
    const tokens = document.itemAt(sentenceIndex).tokens();
    const tagged: RawSentence['tokens'][number][] = [];
    for (let tokenIndex = 0; tokenIndex < tokens.length(); tokenIndex++) {
      const token = tokens.itemAt(tokenIndex);
      const upos = token.out(nlp.its.pos);
      // wink tags whitespace it keeps as a token SPACE, which UPOS has no tag for and the aligner needs no token for.
      if (isUpos(upos)) {
        tagged.push({ text: token.out(nlp.its.value), upos });
      }
    }
    sentences.push({ tokens: tagged });
  }
  return assembleDocument(text, sentences);
};

/** {@link parseTextLocal} as a {@link Parser}. */
export const localParser: Parser = async (text) => parseTextLocal(text);
