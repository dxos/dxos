//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { trim } from '@dxos/util';

import { MarkdownOperation } from '#types';

/** Grammar runs on every pause in typing, so it uses the cheapest model that is good at it. */
const GRAMMAR_MODEL = 'com.anthropic.model.claude-haiku-4-5.default';

const Issues = Schema.Struct({ issues: Schema.Array(MarkdownOperation.GrammarIssue) });

const prompt = (blocks: readonly { id: string; text: string }[]) => trim`
  You are a proofreader. Find grammar mistakes in the blocks below: agreement, tense, articles, missing or doubled
  words, wrong word forms, and confused words (their/there, its/it's, affect/effect).
  Do not report spelling mistakes, style preferences, punctuation choices, or anything in names or code.
  For each mistake give the block id, the shortest exact text that is wrong (copied character for character) and
  occurs only once in its block (add neighbouring words until it does), its correction, and what is wrong in at most
  six words. Report nothing for a correct block.

  ${blocks.map(({ id, text }) => `<block id="${id}">${text}</block>`).join('\n')}
`;

export default MarkdownOperation.CheckGrammar.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ blocks }) {
      if (blocks.length === 0) {
        return { issues: [] };
      }

      // A model failure is a defect: the proofing pass logs it and shows no grammar findings.
      const response = yield* LanguageModel.generateObject({ prompt: prompt(blocks), schema: Issues }).pipe(
        Effect.provide(AiService.languageModel(GRAMMAR_MODEL).pipe(Layer.orDie)),
        Effect.timeout('20 seconds'),
        Effect.orDie,
      );
      const ids = new Set(blocks.map(({ id }) => id));
      return { issues: response.value.issues.filter((issue) => ids.has(issue.id)) };
    }),
  ),
);
