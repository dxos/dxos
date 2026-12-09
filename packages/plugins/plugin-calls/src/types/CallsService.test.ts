//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as CallsService from './CallsService.ts';

describe('CallsService', () => {
  test('a transcript event is a speaker segment or a gap', ({ expect }) => {
    const decode = Schema.decodeUnknownSync(CallsService.TranscriptEvent);
    const segment = decode({ speaker: 'did:halo:alice', text: 'hello', started: '2026-12-09T10:00:00.000Z' });
    const gap = decode({ _tag: 'TranscriptGap', from: '2026-12-09T10:00:01.000Z', to: '2026-12-09T10:00:09.000Z' });

    expect(CallsService.isTranscriptGap(segment)).toBe(false);
    expect(CallsService.isTranscriptGap(gap)).toBe(true);
  });
});
