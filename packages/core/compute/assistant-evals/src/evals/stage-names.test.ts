//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { stageNames, stripComments } from './stage-names.ts';

describe('stageNames', () => {
  test('reads the stages declared in code, not words in comments', ({ expect }) => {
    const source = [
      '// extract orgs, contacts, tasks and summarize emails',
      "/* Stage.map('summaries', …) is for later. */",
      "const pipeline = Pipeline.make(Stage.map('ingest', ingest), Stage.map('contacts', contacts));",
    ].join('\n');
    expect(stageNames(source)).toEqual(['ingest', 'contacts']);
  });

  test('keeps a // inside a string, such as a URL beside a stage', ({ expect }) => {
    const source = [
      "const api = 'https://api.example.com/v1'; Stage.map('fetch', fetchFrom(api));",
      'const other = "http://x.example//y"; // a comment',
      "Stage.map('summaries', summarize);",
    ].join('\n');
    expect(stageNames(source)).toEqual(['fetch', 'summaries']);
    expect(stripComments(source)).toContain("'https://api.example.com/v1'");
    expect(stripComments(source)).not.toContain('a comment');
  });

  test('skips escaped quotes inside a string', ({ expect }) => {
    expect(stageNames("const note = 'it\\'s // fine'; Stage.map('tasks', fileTasks);")).toEqual(['tasks']);
  });
});
