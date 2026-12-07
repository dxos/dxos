//
// Copyright 2026 DXOS.org
//

import type * as Trace from '@dxos/compute/Trace';

import { takeAttachments } from './attachments.ts';
import { formatPrinted } from './format.ts';

/** Characters of text one program may print before the rest is cut. */
export const DEFAULT_MAX_OUTPUT = 8_000;

/**
 * Turns what a program prints into `Trace.ScriptPrint` payloads: a line of text per call, and each
 * file or image in it as content, with a line standing in the text for it.
 *
 * The budget is spent here, where the program runs, so one that prints without end costs its reader
 * `maxOutput` characters rather than a trace of everything it said.
 */
export const makePrinter = (maxOutput: number, emit: (print: Trace.ScriptPrint) => void) => {
  let lines = 0;
  let printed = 0;
  let truncated = false;
  return {
    print: (...values: unknown[]): void => {
      // Taken before the budget is checked: a file is not text, so a long log does not cost the model the file.
      const printable = takeAttachments(values, emit);
      if (truncated) {
        return;
      }
      const line = printable.map(formatPrinted).join(' ');
      // The joining newline counts against the budget: a loop printing nothing at all is all
      // separators, which would otherwise grow the output without ever spending it.
      const separator = lines > 0 ? 1 : 0;
      lines++;
      if (printed + separator + line.length > maxOutput) {
        truncated = true;
        emit({
          _tag: 'text',
          text: `${line.slice(0, Math.max(0, maxOutput - printed - separator))}\n${truncationWarning(maxOutput)}`,
        });
        return;
      }
      printed += separator + line.length;
      emit({ _tag: 'text', text: line });
    },
  };
};

/** Tells the model its output was cut, and how to get what it needs within the cap next time. */
const truncationWarning = (maxOutput: number): string =>
  `[output truncated: an eval result is capped at ${maxOutput} characters and the rest was dropped. ` +
  'Print less — counts, the specific fields you need, or a slice — and run again if you need more.]';
