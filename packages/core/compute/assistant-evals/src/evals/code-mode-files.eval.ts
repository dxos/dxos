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
import { type SheetCell, renderPdf, renderWordPng, renderXlsx, renderZip } from './files/fixtures.ts';

/**
 * Code mode reading a file the user handed it, as Composer runs it: the effect dialect, as an agent session. The answer
 * is only in what the file shows — a word drawn as pixels, a figure in a compressed PDF stream — so the model has to be
 * shown the file, not its bytes. Reading one file is one program, so each run should take two turns.
 */
const TIMEOUT = 3 * 60 * 1_000;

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
const seedFile = (bytes: Uint8Array, name: string, type: string) =>
  Effect.fnUntraced(function* () {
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

//
// A broker's export: a zip of spreadsheets, whose dates are serial numbers only their styles make dates.
//

const at = (date: string): SheetCell => ({ date: new Date(`${date}Z`) });

const CASH_OPERATIONS: readonly (readonly SheetCell[])[] = [
  ['ID', 'Type', 'Time', 'Comment', 'Symbol', 'Amount'],
  ['70211', 'deposit', at('2026-09-03T09:12:44'), 'Transfer in', '', { amount: 5000 }],
  ['70388', 'DIVIDENT', at('2026-09-15T13:00:00'), 'AAPL.US USD 0.2600/ SHR', 'AAPL.US', { amount: 12.48 }],
  ['70389', 'Withholding Tax', at('2026-09-15T13:00:00'), 'AAPL.US USD WHT 15%', 'AAPL.US', { amount: -1.87 }],
  ['70412', 'DIVIDENT', at('2026-09-30T23:40:00'), 'PG.US USD 1.0065/ SHR', 'PG.US', { amount: 10.07 }],
  ['70533', 'DIVIDENT', at('2026-10-01T00:30:00'), 'MSFT.US USD 0.8300/ SHR', 'MSFT.US', { amount: 23.15 }],
  ['70702', 'DIVIDENT', at('2026-10-14T13:00:00'), 'KO.US USD 0.5100/ SHR', 'KO.US', { amount: 31.62 }],
  ['70703', 'Withholding Tax', at('2026-10-14T13:00:00'), 'KO.US USD WHT 15%', 'KO.US', { amount: -4.74 }],
  ['70950', 'DIVIDENT', at('2026-10-28T13:00:00'), 'JNJ.US USD 1.2400/ SHR', 'JNJ.US', { amount: 18.07 }],
  ['71034', 'DIVIDENT', at('2026-11-01T00:05:00'), 'AAPL.US USD 0.2600/ SHR', 'AAPL.US', { amount: 12.48 }],
  ['71102', 'withdrawal', at('2026-11-05T14:02:09'), 'Transfer out', '', { amount: -750 }],
];

/** October's gross dividends: MSFT, KO and JNJ; not PG the evening before, nor AAPL just after midnight. */
const OCTOBER_DIVIDENDS = '72.84';

const ARCHIVE_NAME = 'xtb-export-2026.zip';

const archive = () =>
  renderZip([
    { path: 'cash-operations.xlsx', data: renderXlsx('Cash Operations', CASH_OPERATIONS) },
    {
      path: 'open-positions.xlsx',
      data: renderXlsx('Open Positions', [
        ['Symbol', 'Volume', 'Open time', 'Open price'],
        ['AAPL.US', { amount: 48 }, at('2025-02-11T15:31:07'), { amount: 187.42 }],
        ['KO.US', { amount: 62 }, at('2025-06-02T16:05:51'), { amount: 61.3 }],
      ]),
    },
    { path: 'README.pdf', data: renderPdf(['XTB account export', 'Generated 2026-12-01']) },
  ]);

evalite('Code mode files — read a spreadsheet in a zip', {
  data: [{ input: null }],
  task: fileRunner({
    name: 'Code mode files — read a spreadsheet in a zip',
    instructions: trim`
      "${ARCHIVE_NAME}" is my broker's export. What is the total of the dividends paid in October 2026, before
      withholding tax?
    `,
    seed: seedFile(archive(), ARCHIVE_NAME, 'application/zip'),
  }),
  scorers: Scorer.toEvalite([
    Scorer.make({
      name: 'total-read',
      description: `The assistant reports October's gross dividends, ${OCTOBER_DIVIDENDS}.`,
      score: assistantText.pipe(Effect.map((text) => text.includes(OCTOBER_DIVIDENDS))),
    }),
    Scorer.toolCallSuccess(),
    Scorer.turns({ target: 3, budget: 7 }),
  ]),
});
