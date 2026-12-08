//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { EffectDialect } from '@dxos/agent-code-mode';

import * as CodeIndexSkill from './CodeIndexSkill.ts';
import * as Docs from './Docs.ts';

/**
 * The agent's contract with the services is the declarations and the skill's instructions. These
 * assert that join: a method the services have but the docs never mention is one the model will not use.
 */
describe('Docs', () => {
  test('the declarations name every service and every method the services implement', () => {
    const api = Docs.api();
    for (const service of ['Rdf', 'Symbols', 'Design', 'Display', 'Storage']) {
      expect(api).toContain(`const ${service}: Service<`);
    }
    for (const call of ['query(', 'ask(', 'prefixes:', 'vocabulary:', 'declarations(', 'usages(', 'subgraph(']) {
      expect(api).toContain(call);
    }
    for (const call of [
      'markdown(',
      'diagram(',
      'table(',
      'json(',
      'text(',
      'graph(',
      'clear:',
      'get(',
      'set(',
      'keys:',
    ]) {
      expect(api).toContain(call);
    }
  });

  test('the file header is stripped and the doc comments survive', () => {
    const api = Docs.api();
    expect(api).not.toContain('Copyright');
    expect(api).toContain('Persistent, per-project key/value memory');
  });

  test('the skill states the rule the whole design rests on, with examples written as Effect code', () => {
    const instructions = CodeIndexSkill.instructions();
    expect(instructions).toMatch(/only what you publish through `CodeIndex.Display`/);
    // The examples are in the instructions because a local model writes far better SPARQL with them.
    expect(instructions).toContain('PREFIX deus:');
    expect(instructions).toContain('yield* CodeIndex.Rdf');
    expect(instructions).not.toContain('await ');
  });

  test("the dialect's instructions carry the declarations after Composer's own reference", () => {
    const prompt = CodeIndexSkill.dialectInstructions({ operations: [] });
    expect(prompt.startsWith(EffectDialect.instructions({ operations: [] }))).toBe(true);
    expect(prompt).toContain('const Rdf: Service<');
    expect(prompt).toContain(`yield* read('${CodeIndexSkill.KEY}')`);
  });

  test('the diagram DSL is a resource the instructions point at, not a copy in them', () => {
    expect(Object.keys(CodeIndexSkill.skill.resources ?? {})).toEqual(['diagrams.md']);
    expect(CodeIndexSkill.instructions()).toContain(`yield* read('${CodeIndexSkill.KEY}', 'diagrams.md')`);
    expect(CodeIndexSkill.instructions()).not.toContain('same-col X');
  });
});
