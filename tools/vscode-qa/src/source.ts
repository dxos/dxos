//
// Copyright 2026 DXOS.org
//

import { type Expression, type Node, type Program, parseSync, visitorKeys } from 'oxc-parser';
import { storyNameFromExport } from 'storybook/internal/csf/csf-utils';

/** A test that can be named from the source alone. */
export type SourceTest = {
  /** Of its name, from 0. */
  line: number;
  /** Its path as the reporters write it, without the package: describe blocks and title, or a story's file and name. */
  titles: string[];
};

const TEST = new Set(['test', 'it']);

/** What may stand between `test` or `describe` and the call with the title; `each` and `for` make titles at run time. */
const MODIFIERS = new Set([
  'only',
  'skip',
  'todo',
  'fails',
  'fail',
  'fixme',
  'concurrent',
  'sequential',
  'serial',
  'parallel',
  'shuffle',
  'effect',
  'live',
  'scoped',
  'scopedLive',
]);

/** Modifiers that take a condition, and return what takes the title. */
const CONDITIONS = new Set(['skipIf', 'runIf']);

type Call = 'test' | 'describe';

/** What a callee declares; undefined for anything whose title is not the one it is called with. */
const callOf = (callee: Expression): Call | undefined => {
  if (callee.type === 'Identifier') {
    return TEST.has(callee.name) ? 'test' : callee.name === 'describe' ? 'describe' : undefined;
  }
  if (
    callee.type === 'CallExpression' &&
    callee.callee.type === 'MemberExpression' &&
    callee.callee.property.type === 'Identifier' &&
    CONDITIONS.has(callee.callee.property.name)
  ) {
    return callOf(callee.callee.object);
  }
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    const call = callOf(callee.object);
    // Playwright hangs its describe on `test`.
    return call && callee.property.name === 'describe'
      ? 'describe'
      : MODIFIERS.has(callee.property.name)
        ? call
        : undefined;
  }
  return undefined;
};

/** A string the source spells out in full. */
const literalOf = (node: Node | null | undefined): string | undefined => {
  if (node?.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : undefined;
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked ?? undefined;
  }
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const [left, right] = [literalOf(node.left), literalOf(node.right)];
    return left === undefined || right === undefined ? undefined : left + right;
  }
  return undefined;
};

const lineOf = (text: string, offset: number): number => text.slice(0, offset).split('\n').length - 1;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';

/** What is directly inside a node, in the order of the source. */
const childrenOf = (node: Node): Node[] => {
  const fields = new Map<string, unknown>(Object.entries(node));
  return (visitorKeys[node.type] ?? []).flatMap((key) => [fields.get(key)].flat().filter(isNode));
};

const findCalls = (program: Program, text: string): SourceTest[] => {
  const tests: SourceTest[] = [];
  /** The describe block that a function is the body of. */
  const bodies = new Map<Node, string | undefined>();

  // Walked by hand, since oxc-parser's `Visitor` loads its walker from a path that a bundle does not have.
  const walk = (node: Node, scope: readonly string[]) => {
    switch (node.type) {
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
      case 'FunctionDeclaration': {
        const title = bodies.get(node);
        // The titles around a call in any other function depend on who calls that function.
        if (title === undefined) {
          return;
        }
        scope = [...scope, title];
        break;
      }
      case 'CallExpression': {
        const call = callOf(node.callee);
        const [first, ...rest] = node.arguments;
        const title = literalOf(first);
        if (call === 'describe') {
          for (const argument of rest) {
            bodies.set(argument, title);
          }
        } else if (call === 'test' && title !== undefined) {
          tests.push({ line: lineOf(text, first.start), titles: [...scope, title] });
        }
        break;
      }
    }
    for (const child of childrenOf(node)) {
      walk(child, scope);
    }
  };
  walk(program, []);
  return tests;
};

/** The name a story gives itself; null when it is computed, and undefined when it gives none. */
const ownStoryName = (init: Expression | null): string | null | undefined => {
  const story = init?.type === 'TSSatisfiesExpression' || init?.type === 'TSAsExpression' ? init.expression : init;
  if (story?.type !== 'ObjectExpression') {
    return undefined;
  }
  for (const property of story.properties) {
    if (
      property.type === 'Property' &&
      ((property.key.type === 'Identifier' && !property.computed && property.key.name === 'name') ||
        literalOf(property.key) === 'name')
    ) {
      return literalOf(property.value) ?? null;
    }
  }
  return undefined;
};

const findStories = (program: Program, text: string, file: string): SourceTest[] => {
  /** Set after the declaration, as `Story.storyName = 'Name'`. */
  const assigned = new Map<string, string | null>();
  for (const statement of program.body) {
    if (statement.type === 'ExpressionStatement' && statement.expression.type === 'AssignmentExpression') {
      const { left, right } = statement.expression;
      if (
        left.type === 'MemberExpression' &&
        left.object.type === 'Identifier' &&
        left.property.type === 'Identifier' &&
        left.property.name === 'storyName'
      ) {
        assigned.set(left.object.name, literalOf(right) ?? null);
      }
    }
  }
  const [component] = (file.split(/[\\/]/).at(-1) ?? file).split('.');
  return program.body.flatMap((statement) => {
    if (statement.type !== 'ExportNamedDeclaration' || statement.declaration?.type !== 'VariableDeclaration') {
      return [];
    }
    return statement.declaration.declarations.flatMap(({ id, init }): SourceTest[] => {
      if (id.type !== 'Identifier') {
        return [];
      }
      const own = assigned.has(id.name) ? assigned.get(id.name) : ownStoryName(init);
      return own === null
        ? []
        : [{ line: lineOf(text, id.start), titles: [component, own ?? storyNameFromExport(id.name)] }];
    });
  });
};

export const isStoryFile = (file: string): boolean => /\.stories\.tsx?$/.test(file);

/** The tests of a file; undefined while it does not parse. */
export const findTests = (file: string, text: string): SourceTest[] | undefined => {
  const { program, errors } = parseSync(file, text);
  if (errors.some(({ severity }) => severity === 'Error')) {
    return undefined;
  }
  return isStoryFile(file) ? findStories(program, text, file) : findCalls(program, text);
};
