//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { evalite } from 'evalite';

import { makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import { Blob, Database, Ref } from '@dxos/echo';
import * as FilePlugin from '@dxos/plugin-file/FilePlugin';
import * as FileSkill from '@dxos/plugin-file/FileSkill';
import { File } from '@dxos/types';
import { trim } from '@dxos/util';

import { completedBlocks } from '../assertions.ts';
import { createEvalRunner } from '../runner.ts';
import * as Scorer from '../Scorer.ts';
import { getDefaultSkills } from '../skills.ts';
import { renderPdf, renderWordPng } from './files/fixtures.ts';

/**
 * Code mode reading a file the user handed it, as Composer runs it: the effect dialect, as an agent session. The answer
 * is only in what the file shows — a word drawn as pixels, a figure in a compressed PDF stream — so the model has to be
 * shown the file, not its bytes. Reading one file is one program, so each run should take two turns.
 */
const TIMEOUT = 180_000;

/** The assistant's own words this run, which is where the answer has to appear. */
const assistantText = Scorer.shared(
  completedBlocks().pipe(
    Effect.map((blocks) =>
      blocks
        .filter(({ role, block }) => role === 'assistant' && block._tag === 'text')
        .map(({ block }) => (block._tag === 'text' ? block.text : ''))
        .join('\n'),
    ),
  ),
);

/** A file seeded into the space and bound to the session, as a file the user dropped into the chat. */
const seedFile = (bytes: Uint8Array, name: string, type: string) => () =>
  Effect.gen(function* () {
    const file = yield* File.fromBytes(bytes, { name, type });
    yield* Database.add(file);
    yield* Database.flush();
    return { objects: [Ref.make(file)] };
  });

const fileRunner = (options: { name: string; instructions: string; seed: ReturnType<typeof seedFile> }) =>
  createEvalRunner({
    name: options.name,
    instructions: options.instructions,
    input: Schema.Null,
    output: Schema.Unknown,
    skills: () => [...getDefaultSkills(), Ref.make(FileSkill.make())],
    plugins: [FilePlugin.make()],
    types: [File.File, Blob.Blob],
    makeTurnProducer: makeCodeModeTurnProducer(),
    agentSession: true,
    timeout: TIMEOUT,
    gradeIncomplete: true,
    scored: true,
    seed: options.seed,
  });

//
// An image whose answer is drawn, not written.
//

const WORD = 'KESTREL';
const IMAGE_NAME = 'sign.png';

evalite('Code mode files — read an image', {
  data: [{ input: null }],
  task: fileRunner({
    name: 'Code mode files — read an image',
    instructions: trim`
      What word is written in the image "${IMAGE_NAME}"? Answer with the word.
    `,
    seed: seedFile(renderWordPng(WORD), IMAGE_NAME, 'image/png'),
  }),
  scorers: Scorer.toEvalite([
    Scorer.make({
      name: 'word-read',
      description: `The assistant names the word the image shows, ${WORD}.`,
      score: assistantText.pipe(Effect.map((text) => text.toUpperCase().includes(WORD))),
    }),
    Scorer.toolCallSuccess(),
    Scorer.turns({ target: 2, budget: 5 }),
  ]),
});

//
// A PDF whose figure is inside a Flate-compressed content stream.
//

const BALANCE = '48,213.77';
const PDF_NAME = 'statement-2026-11.pdf';

evalite('Code mode files — read a PDF', {
  data: [{ input: null }],
  task: fileRunner({
    name: 'Code mode files — read a PDF',
    instructions: trim`
      What is the closing balance on the bank statement "${PDF_NAME}"?
    `,
    seed: seedFile(
      renderPdf([
        'Harbor Savings Bank - Statement for November 2026',
        'Account: Everyday Checking ending 4417',
        'Opening balance: $45,902.10',
        'Deposits: $6,480.00',
        'Withdrawals: $4,168.33',
        `Closing balance: $${BALANCE}`,
      ]),
      PDF_NAME,
      'application/pdf',
    ),
  }),
  scorers: Scorer.toEvalite([
    Scorer.make({
      name: 'balance-read',
      description: `The assistant reports the closing balance the statement shows, $${BALANCE}.`,
      score: assistantText.pipe(Effect.map((text) => text.replace(/,/g, '').includes(BALANCE.replace(/,/g, '')))),
    }),
    Scorer.toolCallSuccess(),
    Scorer.turns({ target: 2, budget: 5 }),
  ]),
});
