//
// Copyright 2026 DXOS.org
//

import { describe, it } from 'vitest';

import * as Settings from './Settings.ts';

describe('Settings.withDefaults', () => {
  it('keeps what the user set over the default of the app', ({ expect }) => {
    const defaults = { defaultAutoTranscribe: true, defaultLiveSummary: true };
    expect(Settings.withDefaults({}, defaults)).toEqual({ autoTranscribe: true, liveSummary: true });
    expect(Settings.withDefaults({ autoTranscribe: false }, defaults).autoTranscribe).toBe(false);
    expect(Settings.withDefaults({ processHost: 'local' }, {})).toEqual({
      processHost: 'local',
      autoTranscribe: false,
      liveSummary: false,
    });
  });
});
