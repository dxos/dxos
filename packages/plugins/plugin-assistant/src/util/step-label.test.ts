//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { toolStepLabel } from './step-label.ts';

describe('toolStepLabel', () => {
  test.for([
    ['Query Objects', 'Querying objects…'],
    ['Get Objects', 'Getting objects…'],
    ['Create Object', 'Creating object…'],
    ['Run Build', 'Running build…'],
    ['Submit Support Report', 'Submitting support report…'],
    ['Open', 'Opening…'],
    ['Sync Bluesky', 'Syncing Bluesky…'],
    ['Resolve URL', 'Resolving URL…'],
    ['Enable GitHub File Sync', 'Enabling GitHub file sync…'],
    ['ReadRepositoryFile', 'Reading repository file…'],
    ['web_search', 'Using web search…'],
    ['search_files', 'Searching files…'],
    ['UI Snapshot', 'Using UI snapshot…'],
    ['eval', 'Running code…'],
  ])('%s is %s', ([name, label], { expect }) => {
    expect(toolStepLabel(name)).toBe(label);
  });
});
