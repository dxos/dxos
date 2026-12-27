//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { parseSuites, parseTests } from './qa.ts';

const SPEC = [
  '---',
  'id: org.dxos.sample',
  '---',
  '',
  '```mdl',
  'test QA-1: First',
  '  automated:',
  '    - sample-e2e:a.spec.ts#Group › first',
  '    - sample-e2e:b.spec.ts#second',
  '',
  'test QA-2: Second',
  '  status: verified',
  '```',
  '',
  '```mdl',
  'suite smoke: The short ones',
  '  tests: [QA-1]',
  '```',
].join('\n');

describe('parseTests', () => {
  test('every test has its own line, also the second of a fence', ({ expect }) => {
    const lines = SPEC.split('\n');
    const tests = parseTests(SPEC, 'plugin-sample/PLUGIN.mdl');
    expect(tests.map(({ id, line }) => [id, lines[line - 1]])).toEqual([
      ['QA-1', 'test QA-1: First'],
      ['QA-2', 'test QA-2: Second'],
    ]);
    expect(tests.map(({ automated }) => automated.length)).toEqual([2, 0]);
    expect(lines[parseSuites(SPEC, 'plugin-sample/PLUGIN.mdl')[0].line - 1]).toMatch(/^suite smoke/);
  });
});
