//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { InboxStage } from '@dxos/pipeline-email';

import * as ReplyGeneration from '../../types/ReplyGeneration.ts';
import { SUMMARY_PROMPT } from './summary-prompt.ts';

// The mail pipeline stages keep copies of the inbox's prompts, so a pipeline summarizes and drafts as the mailbox does.
describe('prompts the mail pipeline stages share', () => {
  test('a pipeline summarizes a conversation with the prompt the mailbox uses', () => {
    expect(InboxStage.SUMMARY_PROMPT).toBe(SUMMARY_PROMPT);
  });

  test('a pipeline drafts a reply with the instructions the mailbox uses', () => {
    expect(InboxStage.REPLY_INSTRUCTIONS).toBe(ReplyGeneration.INSTRUCTIONS);
  });
});
