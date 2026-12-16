//
// Copyright 2026 DXOS.org
//

// The `## Index` section of REVIEW.md — one bullet per issue. Agents flip the
// status field as they address findings; `unresolved.ts` scrapes unresolved rows
// across runs.
//
//   - <id> - <status> - <ruleId> - <file:line[:col]>
//
// An ignored row names why it was dismissed: `ignored:<reason>`, one of IGNORE_REASONS.

import { type IssuedDiagnostic } from './diagnostics.ts';

/** Pre-index ledger file, folded into REVIEW.md by finalize; still read so an unmigrated store parses. */
export const LEGACY_RESOLUTION_FILE = 'RESOLUTION.md';

/**
 * Why an issue was dismissed; the agent picks one when it sets a row to `ignored:<reason>`.
 * `other` needs a note under `## Appendix` that names the issue id.
 */
export const IGNORE_REASONS = {
  'false-positive': 'the finding is wrong: the code does not break the rule',
  'pre-existing': 'the code predates this change; the PR did not introduce it',
  'out-of-scope': 'real, but belongs in a separate change',
  'intentional': "a deliberate exception: the rule's constraint does not hold here",
  'duplicate': 'another index row already reports the same problem',
  'other': 'none of the above; explained in the appendix',
} as const;

export type IgnoreReason = keyof typeof IGNORE_REASONS;

export const STATUSES = ['unresolved', 'ignored', 'resolved'] as const;

/**
 * A resolution status, as tracked in the REVIEW.md index. Bare `ignored` is the pre-reason form:
 * it still parses so old stores stay readable, but `check-pr.ts` rejects it in a PR's own stores.
 */
export type ResolutionStatus = (typeof STATUSES)[number] | `ignored:${IgnoreReason}`;

const IGNORE_REASON_NAMES = Object.keys(IGNORE_REASONS);

const isIgnoreReason = (value: string): value is IgnoreReason => IGNORE_REASON_NAMES.includes(value);

/** Every status an index row may carry, for messages and the index comment. */
export const STATUS_SYNTAX = `unresolved|resolved|ignored:<${IGNORE_REASON_NAMES.join('|')}>`;

/** Regex source matching one status token, as a capture group. */
export const STATUS_TOKEN = `(unresolved|resolved|ignored(?::(?:${IGNORE_REASON_NAMES.join('|')}))?)`;

// Bullet form (current): `- id - status - rule - file:line[:col]`
const LINE_RE = new RegExp(
  `^\\s*-\\s+\`?([A-Za-z0-9._]+-\\d+)\`?\\s*-\\s*${STATUS_TOKEN}\\s*-\\s+(\\S+)\\s+-\\s+(\\S+)\\s*$`,
  'i',
);
// Legacy one-field form kept so older ledgers still parse until re-finalized.
const LEGACY_LINE_RE = new RegExp(`^\\s*\`?([A-Za-z0-9._]+-\\d+)\`?\\s*-\\s*${STATUS_TOKEN}\\s*$`, 'i');

/** The `ResolutionStatus` a token spells, or null when it is not one. */
export const parseStatus = (token: string): ResolutionStatus | null => {
  const value = token.toLowerCase();
  if (value === 'unresolved' || value === 'resolved' || value === 'ignored') {
    return value;
  }
  const reason = value.startsWith('ignored:') ? value.slice('ignored:'.length) : '';
  return isIgnoreReason(reason) ? `ignored:${reason}` : null;
};

/** Whether a status dismisses its issue, with or without a reason. */
export const isIgnored = (status: ResolutionStatus): boolean => status === 'ignored' || status.startsWith('ignored:');

/** The reason of an `ignored:<reason>` status; undefined for bare `ignored` and every other status. */
export const ignoreReason = (status: ResolutionStatus): IgnoreReason | undefined => {
  const reason = status.startsWith('ignored:') ? status.slice('ignored:'.length) : '';
  return isIgnoreReason(reason) ? reason : undefined;
};

/** One index row; `ruleId` and `location` are absent on legacy one-field rows. */
export type ResolutionEntry = { id: string; status: ResolutionStatus; ruleId?: string; location?: string };

/** Index rows plus the non-empty lines that are neither a row, a heading nor a comment. */
export type ScannedResolution = { entries: ResolutionEntry[]; unparsed: { line: number; text: string }[] };

/** Scan an index section into its rows, in file order; blank lines and `#` / HTML comments are skipped. */
export const scanResolution = (text: string): ScannedResolution => {
  const scanned: ScannedResolution = { entries: [], unparsed: [] };
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('<!--')) {
      continue;
    }
    const full = line.match(LINE_RE);
    const match = full ?? line.match(LEGACY_LINE_RE);
    const status = match ? parseStatus(match[2]) : null;
    if (!match || !status) {
      scanned.unparsed.push({ line: index + 1, text: line });
      continue;
    }
    scanned.entries.push({
      id: match[1],
      status,
      ...(full ? { ruleId: full[3], location: full[4] } : {}),
    });
  }
  return scanned;
};

/** Parse an index section into its rows (see {@link scanResolution}); any line that is not a row throws. */
export const parseResolutionEntries = (text: string): ResolutionEntry[] => {
  const { entries, unparsed } = scanResolution(text);
  if (unparsed.length > 0) {
    const [{ line, text: bad }] = unparsed;
    throw new Error(
      `index:${line}: unparseable line ${JSON.stringify(bad)} — expected \`- <id> - ${STATUS_SYNTAX} - <rule> - <file:line[:col]>\` (notes belong in the appendix)`,
    );
  }
  return entries;
};

/**
 * Render the index rows for a finalized run. New issues default to unresolved;
 * pass `priorStatuses` on re-finalize to keep agent updates.
 */
export const renderResolution = (
  diagnostics: IssuedDiagnostic[],
  priorStatuses: Map<string, ResolutionStatus> | null = null,
): string => {
  const lines = [`<!-- \`- <id> - ${STATUS_SYNTAX} - <rule> - <file:line[:col]>\` -->`, ''];
  if (diagnostics.length === 0) {
    lines.push('<!-- no issues -->');
  } else {
    for (const diagnostic of diagnostics) {
      const location = `${diagnostic.file}:${diagnostic.line}${diagnostic.col != null ? `:${diagnostic.col}` : ''}`;
      const status = priorStatuses?.get(diagnostic.id) ?? 'unresolved';
      lines.push(`- ${diagnostic.id} - ${status} - ${diagnostic.ruleId ?? 'unknown'} - ${location}`);
    }
  }
  return lines.join('\n');
};
