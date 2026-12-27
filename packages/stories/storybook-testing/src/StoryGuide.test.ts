//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as StoryGuide from './StoryGuide.tsx';

describe('StoryGuide', () => {
  test('storyId matches the ids Storybook gives', () => {
    expect(StoryGuide.storyId('stories/stories-assistant/chat/SenderTally', 'RunOnNewMail')).toBe(
      'stories-stories-assistant-chat-sendertally--run-on-new-mail',
    );
    expect(StoryGuide.storyId('plugins/plugin-meeting/stories/Meeting', 'AudioFile')).toBe(
      'plugins-plugin-meeting-stories-meeting--audio-file',
    );
  });
});
