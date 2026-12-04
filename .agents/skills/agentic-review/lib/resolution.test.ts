//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'bun:test';

import { ignoreReason, parseResolutionEntries, renderResolution, scanResolution } from './resolution.ts';

describe('resolution index', () => {
  test('parses ignore reasons and keeps bare `ignored` readable', () => {
    const entries = parseResolutionEntries(
      [
        '- abc-1 - ignored:false-positive - no-casts - a.ts:1',
        '- abc-2 - Ignored:Pre-Existing - no-casts - a.ts:2',
        '- abc-3 - ignored - no-casts - a.ts:3',
      ].join('\n'),
    );
    expect(entries.map(({ status }) => status)).toEqual(['ignored:false-positive', 'ignored:pre-existing', 'ignored']);
    expect(entries.map(({ status }) => ignoreReason(status))).toEqual(['false-positive', 'pre-existing', undefined]);
  });

  test('rejects an unknown reason, naming the valid ones', () => {
    const text = '- abc-1 - ignored:meh - no-casts - a.ts:1';
    expect(scanResolution(text).unparsed).toHaveLength(1);
    expect(() => parseResolutionEntries(text)).toThrow(/ignored:<false-positive\|pre-existing\|/);
  });

  test('renders the prior status, reason included', () => {
    const rendered = renderResolution(
      [{ id: 'abc-1', ruleId: 'no-casts', file: 'a.ts', line: 1, col: null, severity: 'error', body: '' }],
      new Map([['abc-1', 'ignored:duplicate']]),
    );
    expect(rendered).toContain('- abc-1 - ignored:duplicate - no-casts - a.ts:1');
  });
});
