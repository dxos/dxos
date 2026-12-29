//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Citation } from './model.ts';
import { operatorReplyBody, replyBody } from './policy.ts';

const cite = (scope: Citation['scope'], quote: string): Citation => ({
  scope,
  title: 'Summary',
  heading: '',
  source: 'summary',
  quote,
});

describe('replyBody', () => {
  test('runs one passage on from its heading and lists several', ({ expect }) => {
    const body = replyBody('Ada Lind', [cite('client', 'One.'), cite('general', 'Two.'), cite('general', 'Three.')]);
    expect(body).toMatch(/^Hi Ada,\n\nFrom your own records: One\./);
    expect(body).toMatch(/From the rules for every firm:\n- Two\..*\n- Three\./);
  });

  test('says that an agent wrote it, and how to reach a person', ({ expect }) => {
    expect(replyBody('Ada Lind', [])).toContain('generated automatically');
    expect(replyBody('Ada Lind', [])).toContain('speak with a specialist');
    expect(operatorReplyBody('Ada Lind', 'We will call you.')).toBe('Hi Ada,\n\nWe will call you.');
  });
});
