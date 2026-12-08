//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseSync } from 'oxc-parser';

import * as Ontology from '../Ontology.ts';
import type * as Store from '../Store.ts';
import { type Comment, childList, isNode } from '../worker/analyzers/ast.ts';
import { STORY_FILE } from '../worker/analyzers/suites.ts';
import { declarations, membersOf, snippetOf } from '../worker/analyzers/typescript.ts';
import * as Git from './Git.ts';
import * as Protocol from './Protocol.ts';
import * as Tree from './Tree.ts';

/**
 * What changed between two versions of the repository, by declaration rather than by line. Each
 * changed file is parsed at both versions, its declarations (and a class's or interface's members)
 * matched by name, and each that differs is classified: `api` when an exported signature changed or
 * an export came or went, `impl` when only code a caller cannot see did, `docs` when only comments
 * did. Formatting is not a change, and neither is a declaration that only moved or was renamed:
 * one removed and one added with the same code (its own name aside) cancel out.
 *
 * Parsed from the two versions' text, not read from the index: the index holds one version, the
 * working tree, and a comparison names two others.
 */

export class CompareError extends Data.TaggedError('code-index/CompareError')<{ readonly message: string }> {}

/** One version of a declaration or member. */
type Version = {
  /** 1-based line of the first line of `text`. */
  readonly line: number;
  /** As the file has it, doc comment included, dedented. */
  readonly text: string;
  /** Doc comment and signature, bodies elided, as the card's signature view shows it. */
  readonly signature: string;
  /** The code without comments or formatting: equal on both sides means nothing but comments changed. */
  readonly code: string;
  /** The signature without comments or formatting: equal on both sides means a caller sees no change. */
  readonly api: string;
  /** The comments, normalized. */
  readonly doc: string;
};

type Declared = Version & {
  readonly key: string;
  readonly name: string;
  readonly kind: string;
  readonly exported: boolean;
  readonly members: ReadonlyMap<string, Declared>;
};

/** A changed declaration or member, with what it was and what it is. */
export type Entity = {
  readonly key: string;
  readonly name: string;
  readonly kind: string;
  /** Whether the declaration leaves its module, at the head (at the base for a removed one). */
  readonly exported: boolean;
  readonly change: Protocol.ChangeKind;
  readonly status: Protocol.ChangeStatus;
  /** The head's version, or the base's for a removed one: where the card places it. */
  readonly current: Version;
  readonly before?: Version;
  readonly after?: Version;
  readonly members: readonly Entity[];
};

export type FileChange = {
  /** The path at the head; at the base for a removed file. */
  readonly path: string;
  readonly status: Protocol.ChangeStatus;
  /** The most a caller sees of the file's changes; absent for a file that is not code. */
  readonly change?: Protocol.ChangeKind;
  readonly entities: readonly Entity[];
  readonly before?: string;
  readonly after?: string;
};

export type Result = {
  /** What is compared, as the root row says it: `feature vs main`, `#123 title`. */
  readonly label: string;
  readonly files: readonly FileChange[];
};

const CODE = /\.[cm]?[jt]sx?$/;

/** The packages whose `package.json` a comparison adds or changes, named as at the head. */
export const changedPackages = (files: readonly FileChange[]): { readonly name: string; readonly path: string }[] =>
  files.flatMap((file) => {
    const dir =
      file.path === 'package.json' ? '' : file.path.endsWith('/package.json') ? file.path.slice(0, -13) : undefined;
    const name = dir ? packageName(file.after ?? file.before) : undefined;
    return dir && name ? [{ name, path: dir }] : [];
  });

const packageName = (json: string | undefined): string | undefined => {
  try {
    const value: unknown = JSON.parse(json ?? '');
    const name = typeof value === 'object' && value !== null ? Reflect.get(value, 'name') : undefined;
    return typeof name === 'string' ? name : undefined;
  } catch {
    return undefined;
  }
};

/** Files larger than this are listed as changed but not parsed: generated code, not something to read by declaration. */
const MAX_PARSED = 512 * 1024;

/** The most lines a card shows of a file; a whole-file diff past this is cut. */
const MAX_CARD_LINES = 2_000;

const RANK: Record<Protocol.ChangeKind, number> = { api: 3, impl: 2, docs: 1 };

/** The change that matters most to a reader of the API among several. */
export const strongest = (changes: readonly (Protocol.ChangeKind | undefined)[]): Protocol.ChangeKind | undefined =>
  changes.reduce<Protocol.ChangeKind | undefined>(
    (best, change) => (change && (!best || RANK[change] > RANK[best]) ? change : best),
    undefined,
  );

/** Formatting collapsed: whitespace, and the trailing separators a formatter adds or drops. */
export const normalize = (code: string): string =>
  code
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}()[\],;:<>=|&?!.+*/-])\s*/g, '$1')
    .replace(/[,;]+([}\])])/g, '$1')
    .replace(/;+$/, '')
    .trim();

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /(^|[^:'"`\\])\/\/[^\n]*/g;

/** Comments cut by pattern, for text whose comment positions the parser did not record (a member's lines). */
const stripComments = (code: string): string => code.replace(BLOCK_COMMENT, '').replace(LINE_COMMENT, '$1');

const commentsOf = (code: string): string => normalize((code.match(BLOCK_COMMENT) ?? []).join(' '));

const lineStarts = (text: string): number[] => {
  const starts = [0];
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) === 10) {
      starts.push(index + 1);
    }
  }
  return starts;
};

/** The 1-based line holding `offset`. */
const lineOf = (starts: readonly number[], offset: number): number => {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low + 1;
};

/** Where the comments directly above `start` begin: adjacent lines only, so a file header stays with the file. */
const leadingStart = (text: string, comments: readonly Comment[], start: number): number => {
  let begin = start;
  for (let index = comments.length - 1; index >= 0; index--) {
    const comment = comments[index];
    if (comment.end > begin) {
      continue;
    }
    const gap = text.slice(comment.end, begin);
    if (gap.trim() !== '' || (gap.match(/\n/g)?.length ?? 0) > 1) {
      break;
    }
    begin = comment.start;
  }
  return begin;
};

/** The span's text with the parser's comments cut out. */
const withoutComments = (text: string, comments: readonly Comment[], start: number, end: number): string => {
  let out = '';
  let cursor = start;
  for (const comment of comments) {
    if (comment.start >= cursor && comment.end <= end) {
      out += text.slice(cursor, comment.start);
      cursor = comment.end;
    }
  }
  return out + text.slice(cursor, end);
};

const dedented = (text: string): string => Tree.dedent(text.split('\n')).join('\n');

/** The name an export specifier gives, whether an identifier or a string. */
const specifierName = (node: unknown): string | undefined =>
  isNode(node)
    ? typeof node.name === 'string'
      ? node.name
      : typeof node.value === 'string'
        ? node.value
        : undefined
    : undefined;

/** A member is keyed by name and kind, so a getter and its setter stay two. */
const keyOf = (name: string, kind: string): string => `${name}:${kind}`;

/** Which declaration of a merged name speaks for it, as the indexer ranks them: the value ahead of its type. */
const DECLARATION_RANK = ['class', 'function', 'enum', 'variable', 'namespace', 'interface', 'type'];

const rankOf = (kind: string): number => {
  const rank = DECLARATION_RANK.indexOf(kind);
  return rank < 0 ? DECLARATION_RANK.length : rank;
};

/**
 * A module declaring one name twice (`interface X`, `const X`) declares one thing, as the index has it:
 * both texts in source order, the members of both, and the value's kind.
 */
const mergeDeclared = (first: Declared, second: Declared): Declared => {
  const [earlier, later] = first.line <= second.line ? [first, second] : [second, first];
  const join = (field: (declared: Declared) => string, separator: string) =>
    `${field(earlier)}${separator}${field(later)}`;
  return {
    line: earlier.line,
    text: join((declared) => declared.text, '\n\n'),
    signature: join((declared) => declared.signature, '\n\n'),
    code: join((declared) => declared.code, ' '),
    api: join((declared) => declared.api, ' '),
    doc: join((declared) => declared.doc, ' ').trim(),
    key: first.key,
    name: first.name,
    kind: rankOf(first.kind) <= rankOf(second.kind) ? first.kind : second.kind,
    exported: first.exported || second.exported,
    members: new Map([...earlier.members, ...later.members]),
  };
};

/** Every declaration of a module, by key, each with its members. A file that does not parse declares nothing. */
export const declared = (path: string, text: string): Map<string, Declared> => {
  const found = new Map<string, Declared>();
  const parsed = parseSync(path, text);
  const comments = parsed.comments;
  const starts = lineStarts(text);
  const lines = text.split('\n');
  const body = parsed.program.body;

  const version = (start: number, end: number, signature: string): Version => {
    const begin = leadingStart(text, comments, start);
    return {
      line: lineOf(starts, begin),
      text: dedented(text.slice(begin, end)),
      signature: dedented(signature),
      code: normalize(withoutComments(text, comments, start, end)),
      api: normalize(stripComments(signature)),
      doc: normalize(
        comments
          .filter((comment) => comment.start >= begin && comment.end <= end)
          .map((comment) => comment.value)
          .join(' '),
      ),
    };
  };

  // `export { x }` exports a declaration made without `export`; `export … from` re-exports are declarations of their own.
  const exportedLocals = new Set<string>();
  for (const statement of (body as readonly unknown[]).filter(isNode)) {
    const from =
      isNode(statement.source) && typeof statement.source.value === 'string' ? statement.source.value : undefined;
    if (statement.type === 'ExportNamedDeclaration' && !isNode(statement.declaration)) {
      for (const specifier of childList(statement, 'specifiers')) {
        const local = specifierName(specifier.local);
        const exported = specifierName(specifier.exported) ?? local;
        if (!local || !exported) {
          continue;
        }
        if (from === undefined) {
          exportedLocals.add(local);
          continue;
        }
        const code = `export { ${local === exported ? local : `${local} as ${exported}`} } from '${from}';`;
        const key = exported;
        found.set(key, {
          ...version(statement.start, statement.end, code),
          text: code,
          code: normalize(code),
          api: normalize(code),
          key,
          name: exported,
          kind: 'reexport',
          exported: true,
          members: new Map(),
        });
      }
    } else if (statement.type === 'ExportAllDeclaration' && from !== undefined) {
      const alias = specifierName(statement.exported);
      const name = alias ?? `* from '${from}'`;
      const code = text.slice(statement.start, statement.end);
      const key = name;
      found.set(key, {
        ...version(statement.start, statement.end, code),
        key,
        name,
        kind: alias ? 'namespace' : 'reexport',
        exported: true,
        members: new Map(),
      });
    }
  }

  for (const declaration of declarations(body)) {
    const { statement, node } = declaration;
    // A class's statics are its members, compared with the rest of them.
    if (statement.type === 'PropertyDefinition' || statement.type === 'MethodDefinition') {
      continue;
    }
    // A statement declaring several variables is one declaration per declarator.
    const span =
      statement.type === 'VariableDeclaration' && childList(statement, 'declarations').length > 1 ? node : statement;
    const signature = snippetOf(text, declaration, comments) ?? text.slice(span.start, span.end);
    const kind = Tree.semanticKind({ kind: declaration.kind, snippet: signature, path });
    const exported = declaration.exported || exportedLocals.has(declaration.name);
    const members = new Map<string, Declared>();
    for (const member of membersOf(text, node, (offset) => lineOf(starts, offset))) {
      const first = Tree.commentStart(lines, member.line - 1);
      const memberText = lines.slice(first, member.endLine).join('\n');
      const own = lines.slice(member.line - 1, member.endLine).join('\n');
      const key = keyOf(`${member.static === true ? 'static ' : ''}${member.name}`, member.kind);
      members.set(key, {
        line: first + 1,
        text: dedented(memberText),
        signature: dedented([...lines.slice(first, member.line - 1), member.signature].join('\n')),
        code: normalize(stripComments(own)),
        api: normalize(member.signature),
        doc: commentsOf(memberText),
        key,
        name: member.name,
        kind: member.kind,
        exported,
        members: new Map(),
      });
    }
    // A declaration is keyed by its name alone: types and values sharing one are one declaration.
    const key = declaration.name;
    const entry: Declared = {
      ...version(span.start, span.end, signature),
      key,
      name: declaration.name,
      kind,
      exported,
      members,
    };
    const earlier = found.get(key);
    found.set(key, earlier ? mergeDeclared(earlier, entry) : entry);
  }
  return found;
};

/** How a declaration on both sides changed, or `undefined` when only formatting did. */
const classify = (before: Declared, after: Declared): Protocol.ChangeKind | undefined => {
  if (before.code === after.code) {
    return before.doc === after.doc ? undefined : 'docs';
  }
  const visible = before.exported || after.exported;
  return visible && (before.api !== after.api || before.exported !== after.exported) ? 'api' : 'impl';
};

const byLine = (left: Entity, right: Entity): number => left.current.line - right.current.line;

/** The declarations that differ between two versions of one module. */
export const entities = (before: ReadonlyMap<string, Declared>, after: ReadonlyMap<string, Declared>): Entity[] => {
  const changed: Entity[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key);
    const is = after.get(key);
    if (was && is) {
      const change = classify(was, is);
      if (change) {
        changed.push({
          key,
          name: is.name,
          kind: is.kind,
          exported: is.exported,
          change,
          status: 'modified',
          current: is,
          before: was,
          after: is,
          members: entities(was.members, is.members),
        });
      }
    } else {
      const only = is ?? was;
      if (!only) {
        continue;
      }
      changed.push({
        key,
        name: only.name,
        kind: only.kind,
        exported: only.exported,
        change: only.exported ? 'api' : 'impl',
        status: is ? 'added' : 'removed',
        current: only,
        before: was,
        after: is,
        members: [],
      });
    }
  }
  return changed.toSorted(byLine);
};

/** A declaration's code with its own name blanked, so a renamed copy matches the original. */
const fingerprint = (entity: Entity): string => {
  const version = entity.current;
  const name = entity.name.split('.').at(-1) ?? entity.name;
  return `${entity.kind}|${version.code.replace(new RegExp(`\\b${name.replace(/[$]/g, '\\$')}\\b`, 'g'), '\u0001')}`;
};

/**
 * Drops each declaration that was removed in one place and added, unchanged but for its name, in
 * another (or the same) file: a move or a rename says nothing about what the code does.
 */
export const withoutMoves = (files: readonly FileChange[]): FileChange[] => {
  const removed = new Map<string, Entity[]>();
  for (const file of files) {
    for (const entity of file.entities) {
      if (entity.status === 'removed') {
        const key = fingerprint(entity);
        removed.set(key, [...(removed.get(key) ?? []), entity]);
      }
    }
  }
  const moved = new Set<Entity>();
  for (const file of files) {
    for (const entity of file.entities) {
      if (entity.status !== 'added') {
        continue;
      }
      const match = removed.get(fingerprint(entity))?.find((candidate) => !moved.has(candidate));
      if (match) {
        moved.add(match);
        moved.add(entity);
      }
    }
  }
  return files.flatMap((file) => {
    if (file.change === undefined) {
      return [file];
    }
    const kept = file.entities.filter((entity) => !moved.has(entity));
    return kept.length === 0
      ? []
      : [{ ...file, entities: kept, change: strongest(kept.flatMap((entity) => [entity.change])) }];
  });
};

type Resolved = {
  /** The cache key: the comparison's two commits, or the working tree's base. */
  readonly key: string;
  readonly label: string;
  readonly mergeBase: string;
  /** The head commit; absent for the working tree. */
  readonly head?: string;
};

const required = (value: string | undefined, message: string): Effect.Effect<string, CompareError> =>
  value?.trim() ? Effect.succeed(value.trim()) : Effect.fail(new CompareError({ message }));

const shortRef = (ref: string): string => ref.replace(/^origin\//, '');

const resolve = (root: string, comparison: Protocol.Comparison): Effect.Effect<Resolved, CompareError> =>
  Effect.gen(function* () {
    switch (comparison._tag) {
      case 'Worktree': {
        const base = comparison.base ?? (yield* Git.baseBranch(root));
        const mergeBase = yield* required(
          yield* Git.git(root, ['merge-base', 'HEAD', base]),
          `no merge-base between HEAD and ${base}`,
        );
        const branch = yield* Git.currentBranch(root);
        return { key: `worktree:${mergeBase}`, label: `${branch ?? 'working tree'} vs ${shortRef(base)}`, mergeBase };
      }
      case 'Refs': {
        const head = yield* required(
          yield* Git.git(root, ['rev-parse', '--verify', `${comparison.head}^{commit}`]),
          `unknown ref ${comparison.head}`,
        );
        const mergeBase = yield* required(
          yield* Git.git(root, ['merge-base', comparison.base, head]),
          `no merge-base between ${comparison.head} and ${comparison.base}`,
        );
        return {
          key: `${mergeBase}..${head}`,
          label: `${shortRef(comparison.head)} vs ${shortRef(comparison.base)}`,
          mergeBase,
          head,
        };
      }
      case 'Pull': {
        const view = yield* Git.gh(root, [
          'pr',
          'view',
          String(comparison.number),
          '--json',
          'baseRefName,headRefOid,title,mergeCommit',
        ]);
        const pull = parsePull(view);
        if (!pull) {
          return yield* Effect.fail(new CompareError({ message: `pull request #${comparison.number} not found` }));
        }
        // The head may live in a fork; GitHub mirrors every pull request's head under `refs/pull/N/head`.
        yield* Git.git(root, [
          'fetch',
          '--quiet',
          'origin',
          `refs/pull/${comparison.number}/head`,
          `+refs/heads/${pull.baseRefName}:refs/remotes/origin/${pull.baseRefName}`,
        ]);
        // A merged pull request is already in its base, so it is measured from the base as it was before the merge.
        const base = pull.mergeCommit ? `${pull.mergeCommit}^1` : `origin/${pull.baseRefName}`;
        const mergeBase = yield* required(
          yield* Git.git(root, ['merge-base', base, pull.headRefOid]),
          `pull request #${comparison.number} could not be fetched`,
        );
        return {
          key: `${mergeBase}..${pull.headRefOid}`,
          label: `#${comparison.number} ${pull.title}`,
          mergeBase,
          head: pull.headRefOid,
        };
      }
    }
  });

type Pull = {
  readonly baseRefName: string;
  readonly headRefOid: string;
  readonly title: string;
  /** The commit that merged it into its base, once merged. */
  readonly mergeCommit?: string;
};

const parsePull = (json: string | undefined): Pull | undefined => {
  try {
    const value: unknown = JSON.parse(json ?? '');
    const field = (key: string) =>
      typeof value === 'object' && value !== null && typeof Reflect.get(value, key) === 'string'
        ? String(Reflect.get(value, key))
        : undefined;
    const baseRefName = field('baseRefName');
    const headRefOid = field('headRefOid');
    const merged = typeof value === 'object' && value !== null ? Reflect.get(value, 'mergeCommit') : undefined;
    const mergeCommit =
      typeof merged === 'object' && merged !== null && typeof Reflect.get(merged, 'oid') === 'string'
        ? String(Reflect.get(merged, 'oid'))
        : undefined;
    return baseRefName && headRefOid
      ? { baseRefName, headRefOid, title: field('title') ?? '', mergeCommit }
      : undefined;
  } catch {
    return undefined;
  }
};

/** One entry of `git diff --name-status -z`: what happened to a path, and where it was before. */
type Entry = {
  readonly status: Protocol.ChangeStatus;
  readonly path: string;
  readonly from?: string;
  readonly identical: boolean;
};

const parseNameStatus = (output: string): Entry[] => {
  const fields = output.split('\0');
  const entries: Entry[] = [];
  for (let index = 0; index < fields.length - 1;) {
    const code = fields[index++];
    if (code.startsWith('R') || code.startsWith('C')) {
      const from = fields[index++];
      const path = fields[index++];
      // A copy keeps its source, so only the copy is new.
      entries.push(
        code.startsWith('R')
          ? { status: 'modified', path, from, identical: code === 'R100' }
          : { status: 'added', path, identical: false },
      );
    } else {
      const path = fields[index++];
      entries.push({ status: code === 'A' ? 'added' : code === 'D' ? 'removed' : 'modified', path, identical: false });
    }
  }
  return entries;
};

const build = (root: string, resolved: Resolved): Effect.Effect<FileChange[], CompareError> =>
  Effect.gen(function* () {
    const range = resolved.head ? [resolved.mergeBase, resolved.head] : [resolved.mergeBase];
    const [listed, untracked] = yield* Effect.all(
      [
        Git.git(root, ['diff', '--name-status', '-z', '-M', ...range]),
        resolved.head ? Effect.succeed('') : Git.git(root, ['ls-files', '--others', '--exclude-standard', '-z']),
      ],
      { concurrency: 'unbounded' },
    );
    if (listed === undefined) {
      return yield* Effect.fail(new CompareError({ message: 'git diff failed' }));
    }
    const entries = [
      ...parseNameStatus(listed),
      ...(untracked ?? '')
        .split('\0')
        .filter((path) => path.length > 0)
        .map((path): Entry => ({ status: 'added', path, identical: false })),
    ].filter((entry) => !entry.identical);

    const show = (commit: string, path: string) => Git.git(root, ['show', `${commit}:${path}`]);
    const files = yield* Effect.forEach(
      entries,
      (entry) =>
        Effect.gen(function* () {
          const before =
            entry.status === 'added' ? undefined : yield* show(resolved.mergeBase, entry.from ?? entry.path);
          const after =
            entry.status === 'removed'
              ? undefined
              : resolved.head
                ? yield* show(resolved.head, entry.path)
                : yield* Effect.promise(() => readFile(join(root, entry.path), 'utf8').catch(() => undefined));
          if (before === after) {
            return [];
          }
          const parsed =
            CODE.test(entry.path) && (before?.length ?? 0) < MAX_PARSED && (after?.length ?? 0) < MAX_PARSED;
          if (!parsed) {
            return [{ path: entry.path, status: entry.status, entities: [], before, after } satisfies FileChange];
          }
          const changed = entities(
            before === undefined ? new Map() : declared(entry.from ?? entry.path, before),
            after === undefined ? new Map() : declared(entry.path, after),
          );
          return changed.length === 0
            ? []
            : [
                {
                  path: entry.path,
                  status: entry.status,
                  change: strongest(changed.map((entity) => entity.change)),
                  entities: changed,
                  before,
                  after,
                } satisfies FileChange,
              ];
        }),
      { concurrency: 16 },
    );
    return withoutMoves(files.flat()).toSorted((left, right) => left.path.localeCompare(right.path));
  });

/** How long a comparison is reused: the working tree changes with every save, a ref only with a push. */
const WORKTREE_TTL_MS = 3_000;
const REFS_TTL_MS = 60_000;
const MAX_CACHED = 8;

export const CHANGES = 'chg:';
const REPO = `${CHANGES}repo`;
const PACKAGE = `${CHANGES}pkg:`;
const FILE = `${CHANGES}file:`;
const SYMBOL = `${CHANGES}sym:`;
const MEMBER = `${CHANGES}mem:`;

/**
 * The index's id for a comparison's declaration or member: the head's declaration of that name in that
 * file, as the indexer names it. `undefined` for any other comparison id (a package, a file).
 */
export const indexIdOf = (id: string): string | undefined => {
  if (id.startsWith(SYMBOL)) {
    const [path, name] = id.slice(SYMBOL.length).split('|');
    return path && name ? `${Tree.SYMBOL}${Ontology.symbolIri(path, name).value}` : undefined;
  }
  if (id.startsWith(MEMBER)) {
    const [path, owner, member] = id.slice(MEMBER.length).split('|');
    return path && owner && member ? `${Tree.MEMBER}${Ontology.symbolIri(path, owner).value}|${member}` : undefined;
  }
  return undefined;
};

const PACKAGES = `${Tree.DEUS}
SELECT ?name ?path WHERE { ?pkg a deus:Package ; deus:name ?name ; deus:packagePath ?path . FILTER(?path != "") }`;

/** The comparison tree: the repository, each package with changes, its changed files, their changed declarations. */
export const make = (store: Store.Api, root: string) =>
  Effect.gen(function* () {
    const cache = new Map<string, { readonly at: number; readonly result: Effect.Effect<Result, CompareError> }>();

    const compare = (comparison: Protocol.Comparison): Effect.Effect<Result, CompareError> =>
      Effect.gen(function* () {
        const spec = JSON.stringify(comparison);
        const ttl = comparison._tag === 'Worktree' ? WORKTREE_TTL_MS : REFS_TTL_MS;
        const hit = cache.get(spec);
        if (hit && Date.now() - hit.at < ttl) {
          return yield* hit.result;
        }
        const result = yield* Effect.cached(
          Effect.gen(function* () {
            const resolved = yield* resolve(root, comparison);
            return { label: resolved.label, files: yield* build(root, resolved) };
          }).pipe(Effect.tapError(() => Effect.sync(() => cache.delete(spec)))),
        );
        cache.set(spec, { at: Date.now(), result });
        // The oldest go first; a Map iterates in insertion order.
        for (const key of [...cache.keys()].slice(0, Math.max(0, cache.size - MAX_CACHED))) {
          cache.delete(key);
        }
        return yield* result;
      });

    /**
     * The package each changed file belongs to, by the longest package path that contains it.
     * The index holds only the working tree, so a package the comparison adds is read from its own `package.json`.
     */
    const packageOf = (result: Result) =>
      Effect.gen(function* () {
        const indexed = yield* store.select(PACKAGES).pipe(Effect.orElseSucceed(() => []));
        const byPath = new Map(indexed.map((row) => [row.path, row.name]));
        for (const pkg of changedPackages(result.files)) {
          byPath.set(pkg.path, pkg.name);
        }
        const packages = [...byPath.entries()]
          .map(([path, name]) => ({ name, path }))
          .toSorted((left, right) => right.path.length - left.path.length);
        return (path: string) => packages.find((pkg) => path.startsWith(`${pkg.path}/`));
      });

    /** A story module's named value export is a story, as the indexer records it (`suites.ts`). */
    const isStory = (file: string, entity: Entity, owner?: string): boolean =>
      owner === undefined &&
      STORY_FILE.test(file) &&
      entity.exported &&
      entity.name !== 'default' &&
      (entity.kind === 'variable' || entity.kind === 'function');

    const entityNode = (file: string, entity: Entity, owner?: string): Protocol.TreeNode =>
      new Protocol.TreeNode({
        id: owner === undefined ? `${SYMBOL}${file}|${entity.key}` : `${MEMBER}${file}|${owner}|${entity.key}`,
        label: entity.name,
        kind: owner === undefined ? 'symbol' : 'member',
        branch: entity.members.length > 0,
        detail: isStory(file, entity, owner) ? 'story' : entity.kind,
        change: entity.change,
        status: entity.status,
        exported: owner !== undefined || entity.exported ? undefined : false,
      });

    const find = (result: Result, id: string) => {
      const [path, owner, member] = id.slice(id.startsWith(MEMBER) ? MEMBER.length : SYMBOL.length).split('|');
      const file = result.files.find((candidate) => candidate.path === path);
      const symbol = file?.entities.find((entity) => entity.key === owner);
      return { file, entity: id.startsWith(MEMBER) ? symbol?.members.find((entity) => entity.key === member) : symbol };
    };

    const children = (
      ids: readonly string[],
      comparison: Protocol.Comparison,
    ): Effect.Effect<Protocol.TreeChildren[], CompareError> =>
      Effect.gen(function* () {
        const result = yield* compare(comparison);
        const ownerOf = yield* packageOf(result);
        const groups = new Map<string, { readonly name: string; readonly files: FileChange[] }>();
        for (const file of result.files) {
          const pkg = ownerOf(file.path);
          const key = pkg?.path ?? '';
          const group = groups.get(key) ?? { name: pkg?.name ?? 'repository', files: [] };
          group.files.push(file);
          groups.set(key, group);
        }
        const name = (yield* Git.githubName(root)) ?? root.split('/').at(-1) ?? root;

        const childrenOf = (id: string): Protocol.TreeNode[] => {
          if (id === Protocol.TREE_ROOT) {
            return [new Protocol.TreeNode({ id: REPO, label: name, kind: 'repo', branch: true, detail: result.label })];
          }
          if (id === REPO) {
            return [...groups.entries()]
              .toSorted(([left], [right]) => left.localeCompare(right))
              .map(
                ([path, group]) =>
                  new Protocol.TreeNode({
                    id: `${PACKAGE}${path}`,
                    label: group.name,
                    kind: path === '' ? 'dir' : 'package',
                    branch: true,
                    detail: path || undefined,
                    change: strongest(group.files.map((file) => file.change)),
                  }),
              );
          }
          if (id.startsWith(PACKAGE)) {
            const path = id.slice(PACKAGE.length);
            return (groups.get(path)?.files ?? []).map(
              (file) =>
                new Protocol.TreeNode({
                  id: `${FILE}${file.path}`,
                  label: path === '' ? file.path : file.path.slice(path.length + 1),
                  kind: 'file',
                  branch: file.entities.length > 0,
                  change: file.change,
                  status: file.status,
                }),
            );
          }
          if (id.startsWith(FILE)) {
            const path = id.slice(FILE.length);
            const file = result.files.find((candidate) => candidate.path === path);
            return (file?.entities ?? []).map((entity) => entityNode(path, entity));
          }
          if (id.startsWith(SYMBOL)) {
            const { file, entity } = find(result, id);
            return file && entity ? entity.members.map((member) => entityNode(file.path, member, entity.key)) : [];
          }
          return [];
        };

        return [...new Set(ids)].map((id) => new Protocol.TreeChildren({ id, children: childrenOf(id) }));
      });

    /** A changed item's code on both sides, for its card. */
    const source = (
      id: string,
      comparison: Protocol.Comparison,
    ): Effect.Effect<Protocol.TreeSource | undefined, CompareError> =>
      Effect.gen(function* () {
        const result = yield* compare(comparison);
        if (id.startsWith(FILE)) {
          const path = id.slice(FILE.length);
          const file = result.files.find((candidate) => candidate.path === path);
          if (!file) {
            return undefined;
          }
          const after = (file.after ?? '').split('\n');
          const ownerOf = yield* packageOf(result);
          return new Protocol.TreeSource({
            id,
            title: path.split('/').at(-1) ?? path,
            subtitle: CODE.test(path) ? 'module' : 'file',
            packageName: ownerOf(path)?.name,
            path,
            line: 1,
            code: file.after === undefined ? '' : after.slice(0, MAX_CARD_LINES).join('\n'),
            before: file.before?.split('\n').slice(0, MAX_CARD_LINES).join('\n'),
            truncated: after.length > MAX_CARD_LINES || (file.before?.split('\n').length ?? 0) > MAX_CARD_LINES,
            change: file.change,
            status: file.status,
          });
        }
        if (id.startsWith(SYMBOL) || id.startsWith(MEMBER)) {
          const { file, entity } = find(result, id);
          const owner = id.startsWith(MEMBER) ? find(result, `${SYMBOL}${id.slice(MEMBER.length)}`).entity : undefined;
          if (!file || !entity) {
            return undefined;
          }
          const ownerOf = yield* packageOf(result);
          return new Protocol.TreeSource({
            id,
            title: owner ? `${owner.name}.${entity.name}` : entity.name,
            subtitle: entity.kind,
            packageName: ownerOf(file.path)?.name,
            path: file.path,
            line: entity.current.line,
            code: entity.after?.text ?? '',
            signature: entity.after?.signature ?? '',
            before: entity.before?.text,
            beforeSignature: entity.before?.signature,
            truncated: false,
            change: entity.change,
            status: entity.status,
          });
        }
        return undefined;
      });

    /** Branches by most recent commit and the open pull requests, for the comparison picker. */
    const refs = Effect.gen(function* () {
      const [current, base, branches, pulls] = yield* Effect.all(
        [
          Git.currentBranch(root),
          Git.baseBranch(root),
          Git.git(root, [
            'for-each-ref',
            '--sort=-committerdate',
            '--count=200',
            '--format=%(refname:short)',
            'refs/heads',
            'refs/remotes',
          ]),
          Git.gh(root, [
            'pr',
            'list',
            '--state',
            'open',
            '--limit',
            '100',
            '--json',
            'number,title,headRefName,baseRefName',
          ]),
        ],
        { concurrency: 'unbounded' },
      );
      return new Protocol.Refs({
        current,
        base,
        // `origin` alone is the remote's HEAD symref.
        branches: (branches ?? '')
          .split('\n')
          .filter((name) => name.length > 0 && name !== 'origin' && !name.endsWith('/HEAD')),
        pulls: parsePulls(pulls),
      });
    });

    return { children, source, refs };
  });

const parsePulls = (json: string | undefined): Protocol.Refs['pulls'] => {
  try {
    const value: unknown = JSON.parse(json ?? '[]');
    if (!Array.isArray(value)) {
      return [];
    }
    return value.flatMap((item: unknown) => {
      if (typeof item !== 'object' || item === null) {
        return [];
      }
      const number = Reflect.get(item, 'number');
      const title = Reflect.get(item, 'title');
      const head = Reflect.get(item, 'headRefName');
      const base = Reflect.get(item, 'baseRefName');
      return typeof number === 'number' &&
        typeof title === 'string' &&
        typeof head === 'string' &&
        typeof base === 'string'
        ? [{ number, title, head, base }]
        : [];
    });
  } catch {
    return [];
  }
};
