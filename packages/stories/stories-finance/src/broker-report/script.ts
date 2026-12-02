//
// Copyright 2026 DXOS.org
//

import type * as Prompt from 'effect/ai/Prompt';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Operation from '@dxos/compute/Operation';
import * as FileOperation from '@dxos/plugin-file/FileOperation';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';

import { ACCOUNT_NUMBER, BROKER, STATEMENT_ROWS } from './statement.ts';

const READ = Operation.toolName(FileOperation.Read);
const ADD = Operation.toolName(FinanceOperation.AddTransactions);

/** The objects the script names, as URIs; read when a turn is emitted, since the story creates them at load. */
export type ScriptTargets = { readonly file: string; readonly portfolio: string };

/**
 * A user message the runtime writes to carry a tool's file or text result to the model (after a `Result from <id>:`
 * header), rather than one the user sent.
 */
const isToolResultCarrier = (message: Prompt.Message): boolean =>
  message.role === 'user' &&
  typeof message.content !== 'string' &&
  message.content.some((part) => part.type === 'text' && part.text.startsWith('Result from '));

/** Names of the tools that returned since the user's latest request. */
const toolResultsSinceLastPrompt = (prompt: Prompt.Prompt): string[] => {
  const lastRequest = prompt.content.findLastIndex(
    (message) => message.role === 'user' && !isToolResultCarrier(message),
  );
  return prompt.content
    .slice(lastRequest + 1)
    .flatMap((message) =>
      message.role === 'tool'
        ? message.content.flatMap((part) => (part.type === 'tool-result' ? [part.name] : []))
        : [],
    );
};

/**
 * What a model reading the statement would do, scripted so the story runs offline: read the PDF, record its eight rows
 * with one `AddTransactions` call, then report. Each turn is chosen from the tools that have answered since the prompt.
 */
export const brokerReportScript =
  (targets: () => ScriptTargets): ScriptedLanguageModel.Script =>
  (request) => {
    // Naming a chat is the one call that offers no tools.
    if (request.tools.length === 0) {
      return { parts: [ScriptedLanguageModel.text('Broker statement import')] };
    }
    if (ScriptedLanguageModel.promptIncludes('Reply with exactly one word')(request)) {
      return { parts: [ScriptedLanguageModel.text('stop')] };
    }

    const results = toolResultsSinceLastPrompt(request.prompt);
    if (results.includes(ADD)) {
      return {
        parts: [
          ScriptedLanguageModel.text(
            `Recorded ${STATEMENT_ROWS.length} transactions from the ${BROKER} statement for account ${ACCOUNT_NUMBER} ` +
              'in your Brokerage portfolio: one deposit, three buys, one sell, a dividend, a fee and interest.',
          ),
        ],
      };
    }
    if (results.includes(READ)) {
      return {
        delay: '600 millis',
        parts: [
          ScriptedLanguageModel.reasoning('The statement lists eight activity rows for one USD brokerage account.'),
          ScriptedLanguageModel.text(`The statement covers November 2026 for ${BROKER} account ${ACCOUNT_NUMBER}.`),
          ScriptedLanguageModel.toolCall(ADD, () => ({
            portfolio: targets().portfolio,
            account: {
              name: `${BROKER} ${ACCOUNT_NUMBER}`,
              institution: BROKER,
              number: ACCOUNT_NUMBER,
              currency: 'USD',
              kind: 'brokerage',
            },
            transactions: STATEMENT_ROWS,
          })),
        ],
      };
    }
    return {
      delay: '600 millis',
      parts: [
        ScriptedLanguageModel.text('Reading the statement.'),
        ScriptedLanguageModel.toolCall(READ, () => ({ file: targets().file })),
      ],
    };
  };
