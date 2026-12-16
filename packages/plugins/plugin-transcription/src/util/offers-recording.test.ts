//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { offersRecording } from './offers-recording.ts';

describe('offersRecording', () => {
  test('only a standalone article offers recording', ({ expect }) => {
    expect(offersRecording({ role: 'article' })).toBe(true);
    expect(offersRecording({ role: 'section' })).toBe(false);
  });

  test('a transcript shown as a companion belongs to its host, which controls transcription', ({ expect }) => {
    expect(offersRecording({ role: 'article', companionTo: { id: 'channel' } })).toBe(false);
  });
});
