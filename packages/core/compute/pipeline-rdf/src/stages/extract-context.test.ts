//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { expect } from 'vitest';

import { queuedAiService } from '../testing/index.ts';
import { type ExtractDocument } from '../types/index.ts';
import { extractDocFacts, extractTranscriptFacts } from './extract-facts.ts';

const CONTEXT = 'Alice: Should we move the cache to OPFS?';
const HEADER = 'Earlier messages, for context only';

const ANSWER: ExtractDocument = { text: "Yes, let's do that.", source: 'chat:2', author: 'Bob', date: '2026-06-01' };
const NEXT: ExtractDocument = { text: 'I will write the plan.', source: 'chat:3', author: 'Alice', date: '2026-06-01' };

const fact = (object: string, quote?: string) => ({
  subject: 'Bob',
  predicate: 'decided',
  object,
  factuality: 'CT+',
  polarity: '+',
  ...(quote ? { quote } : {}),
});

const objects = (facts: readonly { assertion: { object: unknown } }[]) =>
  facts.map(({ assertion }) => assertion.object).map((term) => JSON.stringify(term));

/** What the model returns: one fact from the new message, one read out of the context, one it cannot place. */
const PAYLOAD = {
  facts: [
    fact('move the cache to OPFS', "let's do that"),
    fact('ask about the cache', 'Should we move the cache'),
    fact('something unquoted'),
  ],
};

describe('extraction with earlier messages', () => {
  it.effect(
    'one message: the model sees what it answers, and only facts it quotes are kept',
    Effect.fnUntraced(function* () {
      const prompts: unknown[] = [];
      const facts = yield* extractDocFacts({ ...ANSWER, context: CONTEXT }).pipe(
        Effect.provide(queuedAiService([PAYLOAD], prompts)),
      );
      expect(String(prompts[0])).toContain(HEADER);
      expect(String(prompts[0])).toContain(CONTEXT);
      expect(objects(facts)).toHaveLength(1);
      expect(objects(facts)[0]).toContain('move the cache to OPFS');
    }),
  );

  it.effect(
    'a transcript: the same, for the messages before its first',
    Effect.fnUntraced(function* () {
      const prompts: unknown[] = [];
      const docs = [ANSWER, NEXT].map((doc) => ({ ...doc, context: CONTEXT }));
      const results = yield* extractTranscriptFacts(docs).pipe(Effect.provide(queuedAiService([PAYLOAD], prompts)));
      expect(String(prompts[0]).split(CONTEXT)).toHaveLength(2);
      expect(results.map(({ facts }) => facts.length)).toEqual([1, 0]);
    }),
  );

  it.effect(
    'a split batch of a conversation: a later request sees the messages before it, though none precede the batch',
    Effect.fnUntraced(function* () {
      const prompts: unknown[] = [];
      const docs = [{ ...NEXT, source: 'chat:1' }, ANSWER].map((doc) => ({ ...doc, conversation: 'chat' }));
      yield* extractTranscriptFacts(docs, { maxTranscriptChars: NEXT.text.length }).pipe(
        Effect.provide(queuedAiService([{ facts: [] }, { facts: [] }], prompts)),
      );
      expect(String(prompts[0])).not.toContain(HEADER);
      expect(String(prompts[1])).toContain(`Alice: ${NEXT.text}`);
    }),
  );

  it.effect(
    'without context the prompt has no such section and an unquoted fact is kept',
    Effect.fnUntraced(function* () {
      const prompts: unknown[] = [];
      const facts = yield* extractDocFacts(ANSWER).pipe(Effect.provide(queuedAiService([PAYLOAD], prompts)));
      expect(String(prompts[0])).not.toContain(HEADER);
      expect(facts).toHaveLength(3);
    }),
  );
});
