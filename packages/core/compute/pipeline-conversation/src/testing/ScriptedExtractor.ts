//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { type Fact } from '@dxos/echo-memory';

/** One statement a scripted extractor finds; `quote` is what it was read from. */
export type Statement = {
  readonly subject: string;
  readonly predicate: string;
  readonly object: string;
  readonly quote: string;
  /** What sort of thing each is, when the reader says. */
  readonly subjectType?: Fact.EntityKind;
  readonly objectType?: Fact.EntityKind;
};

/** What a scripted extractor finds in one message. */
export type Reader = (text: string, author: string) => readonly Statement[];

const EXTRACTION = 'You extract atomic propositions';
const TRANSCRIPT_MESSAGE = /<message tag="([^"]+)" author="([^"]*)"[^>]*>\n([\s\S]*?)\n<\/message>/g;
const DOCUMENT = /(?:^|\n)Author: ([^\n]*)\nDate: [^\n]*\nMessage:\n([\s\S]*)$/;

const messagesOf = (input: string): { tag?: string; author: string; text: string }[] => {
  const transcript = Array.from(input.matchAll(TRANSCRIPT_MESSAGE), ([, tag, author, text]) => ({ tag, author, text }));
  const document = DOCUMENT.exec(input);
  return transcript.length > 0 || !document ? transcript : [{ author: document[1], text: document[2] }];
};

const STATEMENT =
  /\b(I|We|[A-Z][\w-]*(?: [A-Z][\w-]*)*) (works? (?:on|at)|owns?|leads?|is based in|moved to|decided|prefers?|needs?|depends on|ships?) ([^.!?\n]+)/g;

const THIRD_PERSON: Record<string, string> = {
  'work on': 'works on',
  'work at': 'works at',
  'lead': 'leads',
  'own': 'owns',
  'prefer': 'prefers',
  'need': 'needs',
  'ship': 'ships',
};

/** Reads plain "X works on Y" sentences, so a line someone types gets a fact without a model. */
export const readSentences: Reader = (text, author) =>
  Array.from(text.matchAll(STATEMENT), ([quote, subject, predicate, object]) => ({
    subject: subject === 'I' || subject === 'We' ? author : subject,
    predicate: THIRD_PERSON[predicate] ?? predicate,
    object: object.trim(),
    quote: quote.trim(),
  }));

/** The names in a statement whose kind the reader says. */
const namesOf = ({ subject, object, subjectType, objectType }: Statement) =>
  [
    { label: subject, kind: subjectType },
    { label: object, kind: objectType },
  ].filter(({ kind }) => kind !== undefined);

/**
 * A model that answers fact extraction requests with what `read` finds in each message and nothing else, for tests and
 * stories; the pipeline and the memory around it are the real ones.
 */
export const make =
  (
    read: Reader = readSentences,
    { delay }: Pick<Extract<ScriptedLanguageModel.ScriptedTurn, { parts: unknown }>, 'delay'> = {},
  ) =>
  (request: ScriptedLanguageModel.ScriptedRequest): ScriptedLanguageModel.ScriptedTurn => {
    if (!request.system.includes(EXTRACTION)) {
      return { parts: [ScriptedLanguageModel.text('')] };
    }
    const facts = messagesOf(request.text).flatMap(({ tag, author, text }) =>
      read(text, author).map((statement) => ({
        ...statement,
        factuality: 'CT+',
        polarity: '+',
        ...(tag ? { message: tag } : {}),
      })),
    );
    // Names are asked for of documents only.
    const names = request.system.includes('output "names"') ? facts.flatMap(namesOf) : undefined;
    return {
      parts: [ScriptedLanguageModel.text(JSON.stringify({ facts, names }))],
      ...(delay ? { delay } : {}),
    };
  };
