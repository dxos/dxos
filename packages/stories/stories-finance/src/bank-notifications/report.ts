//
// Copyright 2026 DXOS.org
//

import { type CsvRow, toCsvRows, toTable } from './export.ts';
import { type Stage, type Summary, parsedMessages } from './pipeline.ts';

/** The line the script prints as each step completes. */
export const progressLine = (stage: Stage, { scanned, matched, added }: Summary): string =>
  `${stage}: scanned ${scanned}, matched ${matched}${stage === 'written' ? `, added ${added}` : ''}`;

/**
 * What the script reports after a scan: with `verbose`, one line per message with its class; then the parsed
 * transactions as a table, and the mail that looked like a transaction but no wording read.
 */
export const reportLines = (summary: Summary, verbose: boolean): { lines: string[]; rows: CsvRow[] } => {
  const lines: string[] = [];
  if (verbose) {
    lines.push('');
    for (const { category, from, subject, notification, filtered } of summary.messages) {
      const label = notification ? 'parsed' : filtered ? `skip:${filtered}` : category;
      lines.push(`${label.padEnd(15)}  ${from}  ${subject}`);
    }
  }
  const rows = toCsvRows(parsedMessages(summary));
  lines.push('', rows.length > 0 ? toTable(rows) : 'No transaction notifications parsed.');
  if (summary.filtered > 0) {
    lines.push('', `Skipped ${summary.filtered} retail transactions (card payments, refunds, cash withdrawals).`);
  }
  if (summary.unparsed.length > 0) {
    lines.push('', `Looked like transactions but no wording matched (${summary.unparsed.length}):`);
    lines.push(...summary.unparsed.map((subject) => `  ${subject}`));
  }
  return { lines, rows };
};
