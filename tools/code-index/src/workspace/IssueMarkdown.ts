//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as Issues from './Issues.ts';

/**
 * The issue tracker as a directory of markdown files, `C-<number>.md`, committed with the code so a
 * session without the local database (a cloud run) can read, fix and close issues, and `issue sync`
 * folds its work back. Screenshots stay in the database: the file only notes that one exists.
 */

/** `CODE_INDEX_ISSUES_MD` moves it; by default the directory committed beside this package. */
export const defaultDir = (): string =>
  process.env.CODE_INDEX_ISSUES_MD ?? fileURLToPath(new URL('../../issues', import.meta.url));

export const fileName = (number: number): string => `${Issues.formatId(number)}.md`;

const HEADINGS = { resolution: '## Resolution', comments: '## Comments', state: '## State', metadata: '## Metadata' };

const COMMENT_HEADING = /^### (\S+) · (.*)$/;

// Free-text lines that would read as structure get one more leading backslash, so any text parses back exactly.
const RESERVED = /^\\*(?:## (?:Resolution|Comments|State|Metadata)|### \S+ · .*)$/;

const escape = (text: string): string =>
  text
    .split('\n')
    .map((line) => (RESERVED.test(line) ? `\\${line}` : line))
    .join('\n');

const unescape = (lines: readonly string[]): string =>
  lines.map((line) => (RESERVED.test(line) && line.startsWith('\\') ? line.slice(1) : line)).join('\n');

const longestBacktickRun = (text: string): number => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));

/** Canonical JSON is shown pretty-printed; anything else verbatim, so the stored string survives either way. */
const fenced = (value: string): string[] => {
  const canonical = (() => {
    try {
      return JSON.stringify(JSON.parse(value)) === value;
    } catch {
      return false;
    }
  })();
  const body = canonical ? JSON.stringify(JSON.parse(value), null, 2) : value;
  const fence = '`'.repeat(Math.max(3, longestBacktickRun(body) + 1));
  return [`${fence}${canonical ? 'json' : 'text'}`, ...body.split('\n'), fence];
};

const iso = (ms: number): string => new Date(ms).toISOString();

/** Renders an issue as its markdown file. */
export const format = ({ issue, comments }: Issues.IssueRecord): string =>
  [
    '---',
    `id: ${issue.id}`,
    `status: ${issue.status}`,
    `created: ${iso(issue.created)}`,
    `updated: ${iso(issue.updated)}`,
    ...(issue.screenshotType ? [`screenshot: ${issue.screenshotType}`] : []),
    '---',
    '',
    escape(issue.text),
    '',
    ...(issue.resolution === undefined ? [] : [HEADINGS.resolution, '', escape(issue.resolution), '']),
    ...(comments.length === 0
      ? []
      : [
          HEADINGS.comments,
          '',
          ...comments.flatMap((entry) => [`### ${iso(entry.created)} · ${entry.author}`, '', escape(entry.text), '']),
        ]),
    HEADINGS.state,
    '',
    ...fenced(issue.state),
    '',
    HEADINGS.metadata,
    '',
    ...fenced(issue.metadata),
    '',
  ].join('\n');

const invalid = (message: string) => new Issues.IssuesError({ message: `Malformed issue file: ${message}` });

const time = (value: string | undefined, field: string): number => {
  const ms = value === undefined ? Number.NaN : Date.parse(value);
  if (Number.isNaN(ms)) {
    throw invalid(`${field} is not a time`);
  }
  return ms;
};

/** Reads a fenced block opening at `start`; returns its stored string and the line after the closing fence. */
const readFence = (lines: readonly string[], start: number): { value: string; next: number } => {
  const match = /^(`{3,})(json|text)$/.exec(lines[start] ?? '');
  if (!match) {
    throw invalid(`expected a fenced block at line ${start + 1}`);
  }
  const close = lines.indexOf(match[1], start + 1);
  if (close < 0) {
    throw invalid(`unclosed fence at line ${start + 1}`);
  }
  const body = lines.slice(start + 1, close).join('\n');
  return { value: match[2] === 'json' ? JSON.stringify(JSON.parse(body)) : body, next: close + 1 };
};

/** Parses an issue file written by `format`; throws `Issues.IssuesError` on anything else. */
export const parseUnsafe = (text: string): Issues.IssueRecord => {
  const lines = text.split('\n');
  if (lines[0] !== '---') {
    throw invalid('no frontmatter');
  }
  const end = lines.indexOf('---', 1);
  if (end < 0) {
    throw invalid('unterminated frontmatter');
  }
  const front = new Map(
    lines.slice(1, end).map((line): [string, string] => {
      const colon = line.indexOf(': ');
      return colon < 0 ? [line, ''] : [line.slice(0, colon), line.slice(colon + 2)];
    }),
  );
  const number = Issues.parseId(front.get('id') ?? '');
  if (number === undefined) {
    throw invalid('no id');
  }
  const status = front.get('status');
  const isKnown = (value: string | undefined): value is Issues.Status =>
    Issues.STATUSES.some((known) => known === value);
  if (!isKnown(status)) {
    throw invalid(`unknown status ${status}`);
  }

  // Each section's content sits between a blank line after its heading and a blank line before the next.
  const stateAt = lines.indexOf(HEADINGS.state, end);
  if (stateAt < 0) {
    throw invalid('no state');
  }
  const resolutionAt = lines.slice(0, stateAt).indexOf(HEADINGS.resolution, end);
  const commentsAt = lines.slice(0, stateAt).indexOf(HEADINGS.comments, end);
  const textEnd = [resolutionAt, commentsAt, stateAt].find((index) => index >= 0) ?? stateAt;
  const body = unescape(lines.slice(end + 2, textEnd - 1));
  const resolution =
    resolutionAt < 0 ? undefined : unescape(lines.slice(resolutionAt + 2, (commentsAt < 0 ? stateAt : commentsAt) - 1));

  const comments: Issues.Comment[] = [];
  if (commentsAt >= 0) {
    const starts = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line, index }) => index > commentsAt && index < stateAt && COMMENT_HEADING.test(line));
    starts.forEach(({ line, index }, position) => {
      const match = COMMENT_HEADING.exec(line);
      const next = starts[position + 1]?.index ?? stateAt;
      comments.push({
        created: time(match?.[1], 'comment time'),
        author: match?.[2] ?? '',
        text: unescape(lines.slice(index + 2, next - 1)),
      });
    });
  }

  const state = readFence(lines, stateAt + 2);
  if (lines[state.next + 1] !== HEADINGS.metadata) {
    throw invalid('no metadata');
  }
  const metadata = readFence(lines, state.next + 3);

  const screenshotType = front.get('screenshot');
  const issue: Issues.Issue = {
    id: Issues.formatId(number),
    number,
    created: time(front.get('created'), 'created'),
    updated: time(front.get('updated'), 'updated'),
    status,
    text: body,
    state: state.value,
    metadata: metadata.value,
    ...(screenshotType ? { screenshotType } : {}),
    ...(resolution === undefined ? {} : { resolution }),
  };
  return { issue, comments };
};

export const parse = (text: string): Effect.Effect<Issues.IssueRecord, Issues.IssuesError> =>
  Effect.try({
    try: () => parseUnsafe(text),
    catch: (cause) => (cause instanceof Issues.IssuesError ? cause : invalid(String(cause))),
  });

const fail = (message: string) => (cause: unknown) => new Issues.IssuesError({ message, cause });

/** Opens the markdown tracker in `dir`; the directory is created on the first write. */
export const open = (dir: string = defaultDir()): Issues.Api => {
  const path = (number: number) => join(dir, fileName(number));

  const read = (number: number): Effect.Effect<Issues.IssueRecord | undefined, Issues.IssuesError> =>
    Effect.tryPromise({
      try: () => readFile(path(number), 'utf8'),
      catch: fail(`Cannot read ${path(number)}`),
    }).pipe(
      Effect.catchIf(
        (error) => error.cause instanceof Error && 'code' in error.cause && error.cause.code === 'ENOENT',
        () => Effect.succeed(undefined),
      ),
      Effect.flatMap((text) => (text === undefined ? Effect.succeed(undefined) : parse(text))),
      Effect.mapError(
        (error) => new Issues.IssuesError({ message: `${fileName(number)}: ${error.message}`, cause: error }),
      ),
    );

  const write = (record: Issues.IssueRecord): Effect.Effect<void, Issues.IssuesError> =>
    Effect.tryPromise({
      try: async () => {
        await mkdir(dir, { recursive: true });
        await writeFile(path(record.issue.number), format(record));
      },
      catch: fail(`Cannot write ${path(record.issue.number)}`),
    });

  const numbers = Effect.tryPromise({
    try: () => readdir(dir).catch(() => []),
    catch: fail(`Cannot list ${dir}`),
  }).pipe(
    Effect.map((names) =>
      names
        .map((name) => /^C-(\d+)\.md$/.exec(name))
        .flatMap((match) => (match ? [Number(match[1])] : []))
        .sort((left, right) => left - right),
    ),
  );

  const records = () =>
    numbers.pipe(
      Effect.flatMap((all) => Effect.forEach(all, read)),
      Effect.map((found) => found.flatMap((record) => (record ? [record] : []))),
    );

  const byId = (id: string) => {
    const number = Issues.parseId(id);
    return number === undefined ? Effect.succeed(undefined) : read(number);
  };

  const update = (id: string, change: (record: Issues.IssueRecord) => Issues.IssueRecord) =>
    byId(id).pipe(
      Effect.flatMap((record) => (record ? write(change(record)).pipe(Effect.as(true)) : Effect.succeed(false))),
    );

  return {
    submit: ({ text, state, metadata }) =>
      Effect.gen(function* () {
        const number = Math.max(0, ...(yield* numbers)) + 1;
        const now = Date.now();
        const issue: Issues.Issue = {
          id: Issues.formatId(number),
          number,
          created: now,
          updated: now,
          status: 'open',
          text,
          state,
          metadata,
        };
        yield* write({ issue, comments: [] });
        return issue;
      }),

    list: (options) =>
      records().pipe(
        Effect.map((all) =>
          all
            .map((record) => record.issue)
            .filter((issue) => options?.all || issue.status !== 'closed')
            .reverse(),
        ),
      ),

    get: (id) => byId(id).pipe(Effect.map((record) => record?.issue)),

    screenshot: () => Effect.succeed(undefined),

    setStatus: (id, status, resolution) =>
      update(id, ({ issue, comments }) => ({
        issue: { ...issue, status, resolution: resolution ?? issue.resolution, updated: Date.now() },
        comments,
      })),

    comment: (id, { author, text }) =>
      update(id, ({ issue, comments }) => {
        const now = Date.now();
        return { issue: { ...issue, updated: now }, comments: [...comments, { created: now, author, text }] };
      }),

    comments: (id) => byId(id).pipe(Effect.map((record) => [...(record?.comments ?? [])])),

    records,

    put: write,
  } satisfies Issues.Api;
};
