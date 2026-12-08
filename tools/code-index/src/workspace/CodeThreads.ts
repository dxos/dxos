//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import * as Ontology from '../Ontology.ts';
import type * as Store from '../Store.ts';
import * as Protocol from './Protocol.ts';
import * as Threads from './Threads.ts';
import * as Tree from './Tree.ts';

/**
 * Comment threads as the web UI sees them: anchored through the index to the declaration a line is in,
 * and placed on the line that declaration's code is on now.
 */

export class CodeThreadsError extends Data.TaggedError('code-index/CodeThreadsError')<{
  readonly message: string;
}> {}

type Declaration = { readonly iri: string; readonly line: number; readonly endLine: number };

const declarationsQuery = (file: string) => `${Tree.DEUS}
SELECT ?symbol ?line ?endLine WHERE {
  <${file}> deus:declares ?symbol .
  ?symbol deus:line ?line ; deus:endLine ?endLine ; deus:kind ?kind .
  FILTER(?kind != "top-level" && ?kind != "reexport")
}`;

const linesQuery = (symbols: readonly string[]) => `${Tree.DEUS}
SELECT ?symbol ?line WHERE {
  VALUES ?symbol { ${Tree.values(symbols)} }
  ?symbol deus:line ?line .
}`;

/** The smallest declaration whose lines hold `line`: a method rather than its class. */
export const enclosing = (declarations: readonly Declaration[], line: number): Declaration | undefined =>
  declarations
    .filter((declaration) => declaration.line <= line && line <= declaration.endLine)
    .sort((left, right) => left.endLine - left.line - (right.endLine - right.line))[0];

/** `store` is the index to anchor by; without one (another process holds it) a thread is found by its line's text. */
export const make = (store: Store.Api | undefined, root: string, threads: Threads.Api = Threads.make(root)) => {
  const select = (query: string) => (store === undefined ? Effect.succeed([]) : store.select(query));

  const linesOf = (path: string) =>
    Effect.promise(() =>
      readFile(join(root, path), 'utf8').then(
        (code) => code.split('\n'),
        () => undefined,
      ),
    );

  const declarationsOf = (path: string) =>
    Effect.map(select(declarationsQuery(Ontology.fileIri(path).value)), (rows) =>
      rows.flatMap((row): Declaration[] =>
        row.symbol === undefined ? [] : [{ iri: row.symbol, line: Number(row.line), endLine: Number(row.endLine) }],
      ),
    );

  const toProtocol = (thread: Threads.Thread, line: number) =>
    new Protocol.CodeThread({
      id: thread.id,
      status: thread.status,
      path: thread.anchor.path,
      line,
      messages: thread.messages,
    });

  /** Each thread on the line it is on now, its declaration's first line read from the index. */
  const placed = (all: readonly Threads.Thread[]) =>
    Effect.gen(function* () {
      const symbols = [...new Set(all.flatMap((thread) => (thread.anchor.symbol ? [thread.anchor.symbol] : [])))];
      const rows = symbols.length > 0 ? yield* select(linesQuery(symbols)) : [];
      const starts = new Map(rows.map((row) => [row.symbol, Number(row.line)]));
      const files = new Map<string, readonly string[] | undefined>();
      const result: Protocol.CodeThread[] = [];
      for (const thread of all) {
        const path = thread.anchor.path;
        if (!files.has(path)) {
          files.set(path, yield* linesOf(path));
        }
        const lines = files.get(path) ?? [];
        const start = thread.anchor.symbol === undefined ? undefined : starts.get(thread.anchor.symbol);
        result.push(toProtocol(thread, Threads.locate(thread.anchor, lines, start)));
      }
      return result;
    });

  /** The file and line a tree node's code starts at: a declaration's own, for a symbol. */
  const startOf = (id: string) =>
    Effect.gen(function* () {
      if (!id.startsWith(Tree.SYMBOL)) {
        return undefined;
      }
      const iri = id.slice(Tree.SYMBOL.length);
      const path = Tree.pathOfSymbol(iri);
      const [row] = yield* select(linesQuery([iri]));
      return path === undefined || row?.line === undefined ? undefined : { path, line: Number(row.line) };
    });

  const one = (thread: Threads.Thread | undefined) =>
    thread === undefined ? Effect.succeed(undefined) : Effect.map(placed([thread]), ([first]) => first);

  return {
    list: (path?: string) =>
      Effect.flatMap(threads.list(), (all) =>
        placed(path === undefined ? all : all.filter((thread) => thread.anchor.path === path)),
      ),

    start: (request: {
      readonly id?: string;
      readonly path?: string;
      readonly line?: number;
      readonly text: string;
      readonly author?: string;
    }) =>
      Effect.gen(function* () {
        const at =
          request.path !== undefined && request.line !== undefined
            ? { path: request.path, line: request.line }
            : request.id === undefined
              ? undefined
              : yield* startOf(request.id);
        if (at === undefined) {
          return yield* Effect.fail(new CodeThreadsError({ message: 'A comment attaches to a line of code.' }));
        }
        const lines = yield* linesOf(at.path);
        if (lines === undefined || at.line < 1 || at.line > lines.length) {
          return yield* Effect.fail(new CodeThreadsError({ message: `No line ${at.line} in ${at.path}.` }));
        }
        const declaration = enclosing(yield* declarationsOf(at.path), at.line);
        const thread = yield* threads.start(
          {
            path: at.path,
            line: at.line,
            text: lines[at.line - 1],
            ...(declaration === undefined ? {} : { symbol: declaration.iri, offset: at.line - declaration.line }),
          },
          { author: request.author ?? 'user', text: request.text },
        );
        return toProtocol(thread, at.line);
      }),

    reply: (id: string, text: string) => Effect.flatMap(threads.reply(id, { author: 'user', text }), one),

    setStatus: (id: string, status: Threads.Status) => Effect.flatMap(threads.setStatus(id, status), one),
  };
};
