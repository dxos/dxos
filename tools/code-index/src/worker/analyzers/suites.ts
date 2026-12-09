//
// Copyright 2026 DXOS.org
//

import type * as Ontology from '../../Ontology.ts';
import { type Node, child, childList, isNode, nameOf } from './ast.ts';

/** Storybook's naming convention for a Component Story Format module. */
export const STORY_FILE = /\.stories\.[cm]?[jt]sx?$/;

/** The calls that declare a test or a group of them, in vitest, jest and mocha alike. */
const GROUPS = new Set(['describe', 'suite', 'context']);
const TESTS = new Set(['test', 'it', 'bench']);

/** Whether a reference names the runner's own `describe`/`test` (or a modifier of one): the call that declares a test is no use of anything. */
export const isSuiteCall = (target: string): boolean => {
  const name = target.slice(target.lastIndexOf('#') + 1).split('.')[0];
  return GROUPS.has(name) || TESTS.has(name);
};

/** A node with type-only wrappers taken off: `{…} satisfies Meta`, `{…} as Meta`. */
const unwrap = (node: Node | undefined): Node | undefined =>
  node &&
  (node.type === 'TSSatisfiesExpression' || node.type === 'TSAsExpression' || node.type === 'ParenthesizedExpression')
    ? unwrap(child(node, 'expression'))
    : node;

/** A string a test or story is named by: a literal, or a template's text with each `${…}` kept as written. */
const textOf = (source: string, node: Node | undefined): string | undefined => {
  if (!node) {
    return undefined;
  }
  if ((node.type === 'Literal' || node.type === 'StringLiteral') && typeof node.value === 'string') {
    return node.value;
  }
  if (node.type === 'TemplateLiteral') {
    return source.slice(node.start + 1, node.end - 1);
  }
  return undefined;
};

/**
 * What a call declares, from its callee: `describe(…)`, `test.skip(…)`, `it.each(table)(…)`,
 * `describe.concurrent(…)`. `undefined` for any other call.
 */
const suiteKind = (callee: Node | undefined): 'describe' | 'test' | undefined => {
  if (!callee) {
    return undefined;
  }
  if (callee.type === 'CallExpression') {
    return suiteKind(child(callee, 'callee'));
  }
  if (callee.type === 'MemberExpression') {
    return suiteKind(child(callee, 'object'));
  }
  const name = nameOf(callee);
  return name && GROUPS.has(name) ? 'describe' : name && TESTS.has(name) ? 'test' : undefined;
};

/** The function a `describe` runs to declare its tests: its last function argument. */
const bodyOf = (call: Node): Node | undefined =>
  childList(call, 'arguments')
    .toReversed()
    .find((argument) => argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression');

/**
 * The tests a test file declares, as the runner groups them: each `describe` with the tests and groups
 * it declares, in source order. A call is found wherever it sits (a loop, a helper's body), not only as
 * a statement; a test's own body is not searched, since nothing declared there is a test.
 */
export const testsOf = (source: string, program: Node, lineAt: (offset: number) => number): Ontology.TestFact[] => {
  const collect = (node: Node): Ontology.TestFact[] => {
    if (node.type === 'CallExpression') {
      const kind = suiteKind(child(node, 'callee'));
      if (kind) {
        const name = textOf(source, childList(node, 'arguments')[0]) ?? '(unnamed)';
        const body = kind === 'describe' ? bodyOf(node) : undefined;
        const nested = body ? collect(body) : [];
        return [
          {
            kind,
            name,
            line: lineAt(node.start),
            endLine: lineAt(node.end),
            ...(nested.length > 0 ? { children: nested } : {}),
          },
        ];
      }
    }
    const found: Ontology.TestFact[] = [];
    for (const key in node) {
      const value = node[key];
      if (key === 'parent' || typeof value !== 'object' || value === null) {
        continue;
      }
      for (const item of Array.isArray(value) ? value : [value]) {
        if (isNode(item)) {
          found.push(...collect(item));
        }
      }
    }
    return found;
  };
  return collect(program);
};

/** Storybook's own export, which lists the stories in order; not a story itself. */
const NOT_STORIES = new Set(['default', '__namedExportsOrder']);

/**
 * The stories a Component Story Format module declares — each named value export — and the title and
 * component its default export (the meta) gives them.
 */
export const storiesOf = (
  source: string,
  program: Node,
  lineAt: (offset: number) => number,
): { readonly stories: Ontology.StoryFact[]; readonly title?: string; readonly component?: string } => {
  const statements = childList(program, 'body');
  const locals = new Map<string, Node>();
  for (const statement of statements) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? child(statement, 'declaration') : statement;
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of childList(declaration, 'declarations')) {
        const name = nameOf(child(declarator, 'id'));
        const init = child(declarator, 'init');
        if (name && init) {
          locals.set(name, init);
        }
      }
    }
  }

  const stories: Ontology.StoryFact[] = [];
  let meta: Node | undefined;
  const add = (name: string | undefined, node: Node) => {
    if (name && !NOT_STORIES.has(name)) {
      stories.push({ name, line: lineAt(node.start), endLine: lineAt(node.end) });
    }
  };
  for (const statement of statements) {
    if (statement.type === 'ExportDefaultDeclaration') {
      const declaration = unwrap(child(statement, 'declaration'));
      const name = nameOf(declaration);
      meta = unwrap(name ? locals.get(name) : declaration);
      continue;
    }
    if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type' || child(statement, 'source')) {
      continue;
    }
    const declaration = child(statement, 'declaration');
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of childList(declaration, 'declarations')) {
        add(nameOf(child(declarator, 'id')), statement);
      }
    } else if (declaration?.type === 'FunctionDeclaration') {
      add(nameOf(child(declaration, 'id')), statement);
    } else if (!declaration) {
      for (const specifier of childList(statement, 'specifiers')) {
        if (specifier.exportKind !== 'type') {
          const local = nameOf(child(specifier, 'local'));
          const target = local ? locals.get(local) : undefined;
          add(nameOf(child(specifier, 'exported')), target ?? specifier);
        }
      }
    }
  }

  const valueOf = (key: string): Node | undefined => {
    const entry =
      meta?.type === 'ObjectExpression'
        ? childList(meta, 'properties').find((candidate) => nameOf(child(candidate, 'key')) === key)
        : undefined;
    return entry && child(entry, 'value');
  };
  const title = textOf(source, valueOf('title'));
  const component = nameOf(valueOf('component'));
  return {
    stories,
    ...(title === undefined ? {} : { title }),
    ...(component === undefined ? {} : { component }),
  };
};
